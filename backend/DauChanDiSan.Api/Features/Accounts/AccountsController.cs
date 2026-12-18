using DauChanDiSan.Api.Validation;
using System.ComponentModel.DataAnnotations;
using DauChanDiSan.Api.Data;
using DauChanDiSan.Api.Data.Entities;
using DauChanDiSan.Api.Shared;
using DauChanDiSan.Api.Infrastructure.Storage;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace DauChanDiSan.Api.Features.Accounts;

public sealed record ProfileInput([Required, StringLength(120)] string HoTen,
    [StringLength(450)] string? AnhDaiDienPath, bool ChoPhepCaNhanHoa);
public sealed record AccountAccessInput(bool? HoatDong = null, bool? DoiTac = null, bool? KiemDuyetVanHoa = null);

[ApiController, Route("api/tai-khoan"), Authorize]
public sealed class AccountsController(DauChanDiSanDbContext db, SqlProcedures sql, CurrentUser user, MediaStorage storage) : ControllerBase
{
    [HttpPost("dong-bo")]
    public async Task<IActionResult> Sync(CancellationToken ct)
    {
        var email = user.Email;
        if (!user.EmailVerified || string.IsNullOrWhiteSpace(email)) throw ApiFault.Denied();
        if (email.Length > 254) throw ApiFault.Invalid("Email vượt quá 254 ký tự.");

        // Consume only the verified address, in the same transaction as UID-based sync.
        // The procedure ignores HoTenLanDau for existing UIDs and grants only THANH_VIEN on insert.
        await using var tx = db.Database.CurrentTransaction is null ? await db.Database.BeginTransactionAsync(ct) : null;
        var invitation = await sql.QueryAsync("""
            IF OBJECT_ID(N'dbo.LoiMoiTaiKhoan', N'U') IS NOT NULL
                DELETE FROM dbo.LoiMoiTaiKhoan WITH (HOLDLOCK)
                OUTPUT deleted.HoTen
                WHERE Email=@Email AND HetHanUtc>SYSUTCDATETIME();
            """, ct, ("Email", email.ToLowerInvariant()));
        var name = invitation.SingleOrDefault()?["HoTen"] as string ?? user.DisplayName;
        await sql.RunAsync("dbo.usp_DongBoFirebase", ct, ("FirebaseUid", user.Uid),
            ("Email", email), ("EmailDaXacMinh", true),
            ("HoTenLanDau", name is { Length: > 120 } ? name[..120] : name));
        if (tx is not null) await tx.CommitAsync(ct);
        return Ok(await ProfileByUid(ct));
    }

    [HttpGet("toi"), Authorize(Policy = Roles.Account)]
    public async Task<IActionResult> Me(CancellationToken ct) => Ok(await ProfileByUid(ct));

    [HttpPut("toi"), Authorize(Policy = Roles.Account)]
    public async Task<IActionResult> Update(ProfileInput input, CancellationToken ct)
    {
        var row = await db.NguoiDungs.SingleAsync(x => x.NguoiDungId == user.Id, ct);
        if (input.AnhDaiDienPath is { } path && path != row.AnhDaiDienPath)
        {
            MediaValidation.RequireOwner(user.Id, path);
            await storage.EnsureImageExistsAsync(path, ct);
        }
        (row.HoTen, row.AnhDaiDienPath, row.ChoPhepCaNhanHoa) =
            (input.HoTen.Trim(), input.AnhDaiDienPath, input.ChoPhepCaNhanHoa);
        await db.SaveChangesAsync(ct);
        return Ok(await ProfileByUid(ct));
    }

    private async Task<object> ProfileByUid(CancellationToken ct)
    {
        var row = await db.NguoiDungs.AsNoTracking().SingleAsync(x => x.FirebaseUid == user.Uid, ct);
        var roles = await db.NguoiDungVaiTros.Where(x => x.NguoiDungId == row.NguoiDungId)
            .OrderBy(x => x.MaVaiTro).Select(x => x.MaVaiTro).ToListAsync(ct);
        return new { row.NguoiDungId, row.FirebaseUid, row.HoTen, row.Email, row.EmailDaXacMinh,
            row.AnhDaiDienPath, row.ChoPhepCaNhanHoa, vaiTro = roles };
    }
}

[ApiController, Route("api/quan-tri/tai-khoan"), Authorize(Roles = Roles.Admin)]
public sealed class AccountAdminController(DauChanDiSanDbContext db, CurrentUser user) : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> List([FromQuery, StringLength(320)] string? q,
        [FromQuery] string? vaiTro, [FromQuery] bool? hoatDong,
        [FromQuery, Range(1, int.MaxValue)] int trang = 1, CancellationToken ct = default)
    {
        const int kichThuoc = 30;
        const string searchCollation = "Latin1_General_100_CI_AI_SC";
        var rows = db.NguoiDungs.AsNoTracking();
        if (!string.IsNullOrWhiteSpace(q))
        {
            var term = q.Trim().Replace('Đ', 'D').Replace('đ', 'd');
            rows = rows.Where(x => EF.Functions.Collate(x.HoTen.Replace("Đ", "D").Replace("đ", "d"), searchCollation).Contains(term)
                || (x.Email != null && EF.Functions.Collate(x.Email.Replace("Đ", "D").Replace("đ", "d"), searchCollation).Contains(term)));
        }
        if (hoatDong is bool active)
            rows = rows.Where(x => x.HoatDong == active);
        if (!string.IsNullOrWhiteSpace(vaiTro))
        {
            var role = vaiTro.Trim().ToUpperInvariant();
            if (role is not (Roles.Admin or Roles.Culture or Roles.Partner or Roles.Member))
                throw ApiFault.Invalid("Vai trò không hợp lệ.");
            rows = rows.Where(x => x.NguoiDungVaiTros.Any(r => r.MaVaiTro == role));
            // Everyone starts as a member. This option finds members without additional roles.
            if (role == Roles.Member)
                rows = rows.Where(x => !x.NguoiDungVaiTros.Any(r => r.MaVaiTro != Roles.Member));
        }

        var tong = await rows.CountAsync(ct);
        trang = Math.Min(trang, Math.Max(1, (int)Math.Ceiling((double)tong / kichThuoc)));
        var muc = await rows.OrderBy(x => x.NguoiDungId).Skip((trang - 1) * kichThuoc).Take(kichThuoc)
            .Select(x => new { x.NguoiDungId, x.HoTen, x.Email, x.EmailDaXacMinh, x.HoatDong, x.AnhDaiDienPath,
                vaiTro = x.NguoiDungVaiTros.OrderBy(r => r.MaVaiTro).Select(r => r.MaVaiTro) }).ToListAsync(ct);
        return Ok(new { tong, trang, kichThuoc, muc });
    }

    [HttpPut("{id:int}/truy-cap")]
    public async Task<IActionResult> UpdateAccess(int id, AccountAccessInput input, CancellationToken ct)
    {
        var row = await db.NguoiDungs.Include(x => x.NguoiDungVaiTros).SingleOrDefaultAsync(x => x.NguoiDungId == id, ct)
            ?? throw ApiFault.Missing("Tài khoản không tồn tại.");
        if (id == user.Id || row.NguoiDungVaiTros.Any(x => x.MaVaiTro == Roles.Admin))
            throw ApiFault.Denied();
        if (input.HoatDong is null && input.DoiTac is null && input.KiemDuyetVanHoa is null)
            throw ApiFault.Invalid("Hãy chọn trạng thái hoặc quyền cần thay đổi.");
        if (input.HoatDong is bool active)
            row.HoatDong = active;
        if (input.DoiTac is bool partner)
            SetRole(Roles.Partner, partner);
        if (input.KiemDuyetVanHoa is bool reviewer)
            SetRole(Roles.Culture, reviewer);
        await db.SaveChangesAsync(ct);
        return NoContent();

        void SetRole(string role, bool enabled)
        {
            var current = row.NguoiDungVaiTros.SingleOrDefault(x => x.MaVaiTro == role);
            if (enabled && current is null)
                db.NguoiDungVaiTros.Add(new NguoiDungVaiTro { NguoiDungId = id, MaVaiTro = role });
            if (!enabled && current is not null)
                db.NguoiDungVaiTros.Remove(current);
        }
    }
}
