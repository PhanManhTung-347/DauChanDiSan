using System.ComponentModel.DataAnnotations;
using System.Text.Json.Serialization;
using DauChanDiSan.Api.Data;
using DauChanDiSan.Api.Infrastructure.Firebase;
using FirebaseAdmin.Auth;
using DauChanDiSan.Api.Shared;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace DauChanDiSan.Api.Features.Accounts;

// No UID, password, verification flag or role is accepted, even as an extra JSON field.
[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record AccountInvitationInput(
    [Required, StringLength(120)] string HoTen,
    [Required, EmailAddress, StringLength(254)] string Email);

[ApiController, Route("api/quan-tri/tai-khoan/loi-moi"), Authorize(Roles = Roles.Admin)]
public sealed class AccountInvitationsController(DauChanDiSanDbContext db, SqlProcedures sql, CurrentUser user) : ControllerBase
{
    private async Task RequireSchema(CancellationToken ct)
    {
        var rows = await sql.QueryAsync("SELECT OBJECT_ID(N'dbo.LoiMoiTaiKhoan', N'U') AS Id;", ct);
        if (rows.Single()["Id"] is null)
            throw new ApiFault(503, "Chưa bật lời mời tài khoản. Hãy cập nhật cơ sở dữ liệu bằng DauChanDiSan.sql.");
    }

    [HttpGet]
    public async Task<IActionResult> Pending([FromQuery, Range(1, 100000)] int trang = 1, CancellationToken ct = default)
    {
        await RequireSchema(ct);
        const int kichThuoc = 10;
        var rows = db.Database.SqlQuery<PendingInvitation>($"""
            SELECT LoiMoiId, HoTen, Email, HetHanUtc FROM dbo.LoiMoiTaiKhoan WHERE HetHanUtc > SYSUTCDATETIME()
            """);
        var tong = await rows.CountAsync(ct);
        trang = Math.Min(trang, Math.Max(1, (int)Math.Ceiling((double)tong / kichThuoc)));
        var muc = await rows.OrderByDescending(x => x.LoiMoiId).Skip((trang - 1) * kichThuoc).Take(kichThuoc)
            .Select(x => new { x.LoiMoiId, x.HoTen, x.Email, HetHanUtc = DateTime.SpecifyKind(x.HetHanUtc, DateTimeKind.Utc) })
            .ToListAsync(ct);
        return Ok(new { tong, trang, kichThuoc, muc });
    }

    private sealed record PendingInvitation(int LoiMoiId, string HoTen, string Email, DateTime HetHanUtc);

    [HttpPost]
    public Task<IActionResult> Create(AccountInvitationInput input, CancellationToken ct) => Add(input, null, ct);

    [HttpPost("~/api/quan-tri/tai-khoan")]
    [Microsoft.AspNetCore.RateLimiting.EnableRateLimiting("register")]
    public Task<IActionResult> Provision(AccountInvitationInput input, [FromServices] IAccountProvisioner firebase, CancellationToken ct) =>
        Add(input, firebase, ct);

    private async Task<IActionResult> Add(AccountInvitationInput input, IAccountProvisioner? firebase, CancellationToken ct)
    {
        var name = input.HoTen.Trim();
        var email = input.Email.Trim().ToLowerInvariant();
        if (name.Length == 0 || name.Any(char.IsControl)) throw ApiFault.Invalid("Nhập họ tên hợp lệ.");
        if (!ValidEmail.IsMatch(email)) throw ApiFault.Invalid("Nhập email hợp lệ, ví dụ ten@example.com.");
        if (string.Equals(user.Email, email, StringComparison.OrdinalIgnoreCase))
            throw new ApiFault(409, "Bạn không thể tự mời mình.");

        await RequireSchema(ct);
        await using var tx = db.Database.CurrentTransaction is null ? await db.Database.BeginTransactionAsync(ct) : null;
        // Take the same email range lock as Sync before inspecting the canonical user table.
        await sql.QueryAsync("DELETE dbo.LoiMoiTaiKhoan WHERE Email=@Email AND HetHanUtc <= SYSUTCDATETIME();", ct, ("Email", email));
        var pending = await sql.QueryAsync("""
            SELECT LoiMoiId FROM dbo.LoiMoiTaiKhoan WITH (UPDLOCK,HOLDLOCK) WHERE Email=@Email;
            """, ct, ("Email", email));
        if (pending.Count != 0) throw new ApiFault(409, "Email đã có lời mời đang chờ. Hãy xem danh sách lời mời.");
        var existing = await sql.QueryAsync("""
            SELECT TOP (1) NguoiDungId FROM dbo.NguoiDung
            WHERE LOWER(Email COLLATE Latin1_General_100_BIN2)=@Email;
            """, ct, ("Email", email));
        if (existing.Count != 0) throw new ApiFault(409, "Email đã có tài khoản. Hãy tìm trong danh sách tài khoản, kể cả tài khoản đã khóa.");

        if (firebase != null)
        {
            string uid;
            try { uid = await firebase.CreateUnverifiedAsync(email, name, ct); }
            catch (FirebaseAuthException ex) when (ex.AuthErrorCode == AuthErrorCode.EmailAlreadyExists)
            { throw new ApiFault(409, "Email đã có tài khoản Firebase. Hãy yêu cầu chủ tài khoản đăng nhập để đồng bộ."); }
            catch (FirebaseAuthException)
            { throw new ApiFault(503, "Firebase chưa tạo được tài khoản. Hãy kiểm tra email và thử lại sau."); }

            // Finish local synchronization even if the admin navigates away after Firebase creation.
            // A verified first sign-in can also recover a Firebase account after a database outage.
            try
            {
                var added = await sql.RunAsync("dbo.usp_DongBoFirebase", CancellationToken.None, ("FirebaseUid", uid),
                    ("Email", email), ("EmailDaXacMinh", false), ("HoTenLanDau", name));
                if (tx is not null) await tx.CommitAsync(CancellationToken.None);
                return StatusCode(201, new { nguoiDungId = added.Single()["NguoiDungId"], email });
            }
            catch (Microsoft.Data.SqlClient.SqlException)
            { throw new ApiFault(503, "Đã tạo trên Firebase nhưng chưa đồng bộ được. Chủ tài khoản cần đặt lại mật khẩu, xác minh email rồi đăng nhập để đồng bộ."); }
        }

        var created = await sql.QueryAsync("""
            INSERT dbo.LoiMoiTaiKhoan(HoTen, Email, QuanTriId)
            OUTPUT inserted.LoiMoiId, inserted.HoTen, inserted.Email, inserted.HetHanUtc
            VALUES (@Name, @Email, @Admin);
            """, ct, ("Name", name), ("Email", email), ("Admin", user.Id));
        if (tx is not null) await tx.CommitAsync(ct);
        return StatusCode(201, created.Single());
    }

    // Restrict to dot-atom addresses with a DNS domain. Do not fold dots or plus tags.
    private static readonly System.Text.RegularExpressions.Regex ValidEmail = new(
        @"\A(?=.{1,64}@)[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}\z",
        System.Text.RegularExpressions.RegexOptions.CultureInvariant, TimeSpan.FromMilliseconds(100));

    [HttpDelete("{id:int}")]
    public async Task<IActionResult> Cancel(int id, CancellationToken ct)
    {
        await RequireSchema(ct);
        var rows = await sql.QueryAsync("""
            DELETE dbo.LoiMoiTaiKhoan OUTPUT deleted.LoiMoiId WHERE LoiMoiId=@Id AND HetHanUtc>SYSUTCDATETIME();
            """, ct, ("Id", id));
        if (rows.Count == 0) throw new ApiFault(409, "Lời mời đã hết hạn, đã hủy hoặc tài khoản đã được đồng bộ. Hãy làm mới danh sách.");
        return NoContent();
    }
}
