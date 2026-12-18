using DauChanDiSan.Api.Extensions;
using DauChanDiSan.Api.Features.Experiences.DTOs;
using DauChanDiSan.Api.Validation;
using System.ComponentModel.DataAnnotations;
using System.Text;
using System.Text.RegularExpressions;
using DauChanDiSan.Api.Data;
using DauChanDiSan.Api.Data.Entities;
using DauChanDiSan.Api.Shared;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace DauChanDiSan.Api.Features.Experiences;

[ApiController, Route("api/quan-tri"), Authorize(Roles = Roles.Admin)]
public sealed class ExperienceAdminController(DauChanDiSanDbContext db, SqlProcedures sql, CurrentUser user) : ControllerBase
{
    [HttpGet("trai-nghiem")]
    public async Task<IActionResult> Experiences(string? q, string? trangThai, [FromQuery, Range(1, 5000)] int trang = 1,
        [FromQuery] bool pageInfo = false, CancellationToken ct = default)
    {
        const int pageSize = 30;
        var query = db.TraiNghiems.AsNoTracking();
        if (!string.IsNullOrWhiteSpace(q))
        {
            const string insensitive = "Latin1_General_100_CI_AI_SC";
            var term = q.Trim().Normalize().Replace('đ', 'd').Replace('Đ', 'D');
            query = query.Where(x =>
                EF.Functions.Collate(x.Ten.Replace("đ", "d").Replace("Đ", "D"), insensitive).Contains(term) ||
                EF.Functions.Collate(x.DoiTac.Ten.Replace("đ", "d").Replace("Đ", "D"), insensitive).Contains(term) ||
                EF.Functions.Collate(x.DiSan.Ten.Replace("đ", "d").Replace("Đ", "D"), insensitive).Contains(term));
        }
        if (!string.IsNullOrWhiteSpace(trangThai))
        {
            var status = trangThai.Trim().ToUpperInvariant();
            query = query.Where(x => x.TrangThai == status);
        }

        var ordered = query.OrderByDescending(x => x.TraiNghiemId);
        if (!pageInfo)
            return Ok(await ordered.Skip((trang - 1) * pageSize).Take(pageSize).ToListAsync(ct));

        return Ok(await ordered.ToPageAsync(trang, pageSize, x => new
        {
            x.TraiNghiemId, x.Slug, x.Ten, x.MoTa, x.DiaDiemTapTrung, x.ThoiLuongPhut, x.GiaMoiNguoi,
            x.TrangThai, x.NguoiDuyetId, x.DuyetLucUtc, x.PhienBan, x.VideoPath,
            anhBiaPath = x.AnhBiaPath ?? x.MediaTraiNghiems.Where(m => m.AnhPath != null)
                .OrderBy(m => m.ThuTu).ThenBy(m => m.MediaId).Select(m => m.AnhPath).FirstOrDefault(),
            x.DoiTacId, tenDoiTac = x.DoiTac.Ten, doiTacHoatDong = x.DoiTac.HoatDong,
            x.DiSanId, tenDiSan = x.DiSan.Ten, anhDiSan = x.DiSan.AnhBiaPath,
            diSanCongKhai = db.VwDiSanCongKhais.Any(d => d.DiSanId == x.DiSanId)
        }, ct));
    }

    [HttpGet("trai-nghiem/lua-chon")]
    [ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
    public async Task<IActionResult> ExperienceOptions(CancellationToken ct)
    {
        var doiTac = await db.DoiTacs.AsNoTracking().Where(x => x.HoatDong)
            .OrderBy(x => x.Ten).ThenBy(x => x.DoiTacId)
            .Select(x => new { x.DoiTacId, x.Ten, tinhThanh = x.TinhThanh.Ten }).ToListAsync(ct);
        var diSan = await db.VwDiSanCongKhais.AsNoTracking().OrderBy(x => x.Ten).ThenBy(x => x.DiSanId)
            .Select(x => new { x.DiSanId, x.Ten, x.TinhThanh }).ToListAsync(ct);
        return Ok(new { doiTac, diSan });
    }

    public sealed record AdminExperienceInput
    {
        [Range(1, int.MaxValue)] public int DoiTacId { get; init; }
        [Range(1, int.MaxValue)] public int DiSanId { get; init; }
        [Required, StringLength(180)] public required string Ten { get; init; }
        [Required, StringLength(15000)] public required string MoTa { get; init; }
        [StringLength(250)] public string? DiaDiemTapTrung { get; init; }
        [Range(1, 1440)] public short ThoiLuongPhut { get; init; }
        [Range(typeof(decimal), "0", "999999999999")] public decimal? GiaMoiNguoi { get; init; }
        [StringLength(450)] public string? AnhBiaPath { get; init; }
        public required bool GuiDuyet { get; init; }
        public string? PhienBan { get; init; }
    }

    private static string NewExperienceSlug(string name)
    {
        var text = name.ToLowerInvariant().Replace('đ', 'd').Normalize(NormalizationForm.FormD);
        var slug = Regex.Replace(Regex.Replace(text, @"\p{Mn}", ""), "[^a-z0-9]+", "-").Trim('-');
        if (slug.Length == 0) slug = "trai-nghiem";
        if (slug.Length > 120) slug = slug[..120].TrimEnd('-');
        return $"{slug}-{Guid.NewGuid():N}";
    }

    [HttpPost("trai-nghiem")]
    [HttpPut("trai-nghiem/{id:int}")]
    public async Task<IActionResult> SaveExperience([FromRoute] int? id, AdminExperienceInput input,
        [FromServices] Infrastructure.Storage.MediaStorage storage, CancellationToken ct)
    {
        if (input.GiaMoiNguoi is decimal price && price != decimal.Truncate(price))
            throw ApiFault.Invalid("Giá mỗi người phải là số nguyên đồng.");

        TraiNghiem row;
        if (id is int experienceId)
        {
            row = await db.TraiNghiems.SingleOrDefaultAsync(x => x.TraiNghiemId == experienceId, ct)
                ?? throw ApiFault.Missing("Không tìm thấy trải nghiệm.");
            // EF also checks this rowversion on UPDATE if a partner or reviewer saves during this request.
            if (input.PhienBan != Convert.ToBase64String(row.PhienBan))
                throw new ApiFault(409, "Trải nghiệm đã thay đổi. Đóng và mở lại biểu mẫu để kiểm tra phiên bản mới.");
            if (row.DoiTacId != input.DoiTacId)
                throw ApiFault.Invalid("Không thể chuyển trải nghiệm sang đối tác khác.");
        }
        else
        {
            row = new TraiNghiem { DoiTacId = input.DoiTacId, Slug = NewExperienceSlug(input.Ten) };
        }

        // A draft may retain its existing inactive links, but new links and submissions must be publishable.
        if ((id is null || input.GuiDuyet) && !await db.DoiTacs.AnyAsync(x => x.DoiTacId == input.DoiTacId && x.HoatDong, ct))
            throw ApiFault.Invalid("Đối tác không tồn tại hoặc đã ngừng hoạt động.");
        if ((row.DiSanId != input.DiSanId || input.GuiDuyet) && !await db.VwDiSanCongKhais.AnyAsync(x => x.DiSanId == input.DiSanId, ct))
            throw ApiFault.Invalid("Vui lòng chọn di sản đang công khai.");

        // No replacement means keep the original, even for a partner upload or a bundled image.
        if (input.AnhBiaPath is string cover && cover != row.AnhBiaPath)
        {
            MediaValidation.RequireOwner(user.Id, cover);
            MediaValidation.RequireKind(cover, null);
            await storage.EnsureImageExistsAsync(cover, ct);
            row.AnhBiaPath = cover;
        }
        row.DiSanId = input.DiSanId;
        row.Ten = input.Ten.Trim();
        row.MoTa = input.MoTa.Trim();
        row.DiaDiemTapTrung = string.IsNullOrWhiteSpace(input.DiaDiemTapTrung) ? null : input.DiaDiemTapTrung.Trim();
        row.ThoiLuongPhut = input.ThoiLuongPhut;
        row.GiaMoiNguoi = input.GiaMoiNguoi;
        row.TrangThai = input.GuiDuyet ? "CHO_DUYET" : "NHAP";
        row.NguoiDuyetId = null;
        row.DuyetLucUtc = null;
        if (id is null) db.TraiNghiems.Add(row);
        await db.SaveChangesAsync(ct);
        return StatusCode(id is null ? 201 : 200, new { row.TraiNghiemId, row.TrangThai, row.PhienBan, row.Slug });
    }

    [HttpGet("trai-nghiem/{id:int}/xem-truoc")]
    [ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
    public async Task<IActionResult> Preview(int id, CancellationToken ct)
    {
        var experience = await db.TraiNghiems.AsNoTracking().Where(x => x.TraiNghiemId == id)
            .Select(x => new { x.TraiNghiemId, x.DoiTacId, x.DiSanId, x.Slug,
                x.Ten, x.TrangThai, x.PhienBan, x.MoTa, x.DiaDiemTapTrung, x.ThoiLuongPhut, x.GiaMoiNguoi,
                x.AnhBiaPath, x.VideoPath, tenDoiTac = x.DoiTac.Ten, doiTacHoatDong = x.DoiTac.HoatDong,
                tenDiSan = x.DiSan.Ten, diSanCongKhai = db.VwDiSanCongKhais.Any(d => d.DiSanId == x.DiSanId) })
            .SingleOrDefaultAsync(ct) ?? throw ApiFault.Missing("Không tìm thấy trải nghiệm.");
        var media = await db.MediaTraiNghiems.AsNoTracking().Where(x => x.TraiNghiemId == id)
            .OrderBy(x => x.ThuTu).Select(x => new { x.MediaId, x.AnhPath, x.VideoPath, x.ChuThich }).ToListAsync(ct);
        var now = DateTime.UtcNow;
        var slots = await db.LichTraiNghiems.AsNoTracking().Where(x => x.TraiNghiemId == id && x.KetThucUtc > now)
            .OrderBy(x => x.BatDauUtc).ThenBy(x => x.LichTraiNghiemId).Take(10)
            .Select(x => new { x.LichTraiNghiemId, x.BatDauUtc, x.KetThucUtc, x.SucChua, x.TrangThai }).ToListAsync(ct);
        return Ok(new { traiNghiem = experience, media, lich = slots });
    }

    // Unlike public media, this read is admin-only and the upload must be attached to this experience or one of its reviews.
    [HttpGet("trai-nghiem/{id:int}/xem-truoc/media")]
    [ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
    public async Task<IActionResult> PreviewMedia(int id, [FromQuery, Required, StringLength(450)] string path,
        [FromServices] Infrastructure.Storage.MediaStorage storage, CancellationToken ct)
    {
        const string exact = "Latin1_General_100_BIN2";
        if (!path.StartsWith("users/", StringComparison.Ordinal) || !(
            await db.TraiNghiems.AnyAsync(x => x.TraiNghiemId == id && (EF.Functions.Collate(x.AnhBiaPath!, exact) == path || EF.Functions.Collate(x.VideoPath!, exact) == path), ct) ||
            await db.MediaTraiNghiems.AnyAsync(x => x.TraiNghiemId == id && (EF.Functions.Collate(x.AnhPath!, exact) == path || EF.Functions.Collate(x.VideoPath!, exact) == path), ct) ||
            await db.DanhGiaTraiNghiems.AnyAsync(x => x.TraiNghiemId == id && (EF.Functions.Collate(x.AnhPath!, exact) == path || EF.Functions.Collate(x.VideoPath!, exact) == path), ct)))
            throw ApiFault.Missing("Media không thuộc trải nghiệm này.");
        var (content, type) = await storage.DownloadAsync(path, ct);
        Response.Headers.XContentTypeOptions = "nosniff";
        return File(content, type, enableRangeProcessing: true);
    }

    public sealed record ExperiencePublishInput
    {
        public required bool CongKhai { get; init; }
        public string? TrangThaiCu { get; init; }
        public string? PhienBan { get; init; }
    }

    [HttpPut("trai-nghiem/{id:int}/cong-khai")]
    public async Task<IActionResult> Publish(int id, ExperiencePublishInput input, CancellationToken ct)
    {
        // Hold the checked row through the procedure's update, including when two admins act at once.
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        if (input.TrangThaiCu != null || input.PhienBan != null)
        {
            var current = await db.TraiNghiems
                .FromSql($"SELECT * FROM dbo.TraiNghiem WITH (UPDLOCK) WHERE TraiNghiemId = {id}")
                .AsNoTracking().Select(x => new { x.TrangThai, x.PhienBan }).SingleOrDefaultAsync(ct)
                ?? throw ApiFault.Missing("Không tìm thấy trải nghiệm.");
            if ((input.TrangThaiCu != null && input.TrangThaiCu != current.TrangThai) ||
                (input.PhienBan != null && input.PhienBan != Convert.ToBase64String(current.PhienBan)))
                throw new ApiFault(409, "Trải nghiệm đã thay đổi. Vui lòng tải lại và kiểm tra trước khi duyệt hoặc ẩn.");
        }
        await sql.RunAsync("dbo.usp_DuyetTraiNghiem", ct, ("QuanTriId", user.Id),
            ("TraiNghiemId", id), ("CongKhai", input.CongKhai));
        await tx.CommitAsync(ct);
        return NoContent();
    }

    [HttpGet("trai-nghiem/{id:int}/danh-gia")]
    public async Task<IActionResult> ReviewQueue(int id, [Range(1, 5000)] int trang = 1, CancellationToken ct = default) =>
        Ok(await db.DanhGiaTraiNghiems.AsNoTracking().Where(x => x.TraiNghiemId == id)
            .OrderByDescending(x => x.TaoLucUtc).ThenBy(x => x.NguoiDungId).ToPageAsync(trang, 20,
                x => new { x.NguoiDungId, tenNguoiViet = x.YeuCauThamGium.NguoiDung.HoTen,
                    x.SoSao, x.NoiDung, x.AnhPath, x.VideoPath, x.CongKhai, x.TaoLucUtc }, ct));

    [HttpPut("trai-nghiem/{id:int}/danh-gia/{accountId:int}/cong-khai")]
    public async Task<IActionResult> ModerateReview(int id, int accountId, PublishInput input, CancellationToken ct)
    {
        var review = await db.DanhGiaTraiNghiems.FindAsync([accountId, id], ct)
            ?? throw ApiFault.Missing("Không tìm thấy đánh giá.");
        review.CongKhai = input.CongKhai;
        await db.SaveChangesAsync(ct);
        return NoContent();
    }

    [HttpPost("doi-tac")]
    [HttpPut("doi-tac/{id:int}")]
    public async Task<IActionResult> SavePartner(int? id, PartnerInput input, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(input.DienThoai) && string.IsNullOrWhiteSpace(input.Email))
            throw ApiFault.Invalid("Cần ít nhất số điện thoại hoặc email.");
        var row = id is int p ? await db.DoiTacs.FindAsync([p], ct)
            ?? throw ApiFault.Missing("Đối tác không tồn tại.") : new DoiTac();
        if (row.AnhDaiDienPath != input.AnhDaiDienPath) MediaValidation.RequireOwner(user.Id, input.AnhDaiDienPath);
        (row.TinhThanhId, row.Ten, row.MoTa, row.DienThoai, row.Email, row.DiaChi, row.AnhDaiDienPath, row.HoatDong) =
            (input.TinhThanhId, input.Ten.Trim(), input.MoTa, input.DienThoai, input.Email, input.DiaChi, input.AnhDaiDienPath, input.HoatDong);
        if (id is null) db.DoiTacs.Add(row);
        await db.SaveChangesAsync(ct);
        return Ok(new { row.DoiTacId });
    }

    [HttpGet("doi-tac/{id:int}/thanh-vien")]
    public async Task<IActionResult> Members(int id, CancellationToken ct) =>
        Ok(await db.ThanhVienDoiTacs.AsNoTracking().Where(x => x.DoiTacId == id).OrderBy(x => x.NguoiDungId)
            .Select(x => new { x.NguoiDungId, x.NguoiDung.HoTen, x.Quyen, x.HoatDong }).ToListAsync(ct));

    [HttpPut("doi-tac/{id:int}/thanh-vien/{accountId:int}")]
    public async Task<IActionResult> SaveMember(int id, int accountId, PartnerMemberInput input, CancellationToken ct)
    {
        if (!await db.DoiTacs.AnyAsync(x => x.DoiTacId == id, ct)) throw ApiFault.Missing("Không tìm thấy đơn vị.");
        if (!await db.NguoiDungVaiTros.AnyAsync(x => x.NguoiDungId == accountId && x.MaVaiTro == Roles.Partner && x.NguoiDung.HoatDong, ct))
            throw ApiFault.Invalid("Vui lòng chọn tài khoản đang hoạt động và có quyền đối tác.");
        var row = await db.ThanhVienDoiTacs.FindAsync([id, accountId], ct);
        if (row is null)
        {
            row = new ThanhVienDoiTac { DoiTacId = id, NguoiDungId = accountId };
            db.ThanhVienDoiTacs.Add(row);
        }
        (row.Quyen, row.HoatDong) = (input.Quyen, input.HoatDong);
        await db.SaveChangesAsync(ct);
        return NoContent();
    }
}
