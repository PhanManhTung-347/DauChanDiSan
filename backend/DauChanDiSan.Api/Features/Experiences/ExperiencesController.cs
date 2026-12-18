using DauChanDiSan.Api.Extensions;
using DauChanDiSan.Api.Features.Experiences.DTOs;
using DauChanDiSan.Api.Validation;
using System.ComponentModel.DataAnnotations;
using DauChanDiSan.Api.Data;
using DauChanDiSan.Api.Data.Entities;
using DauChanDiSan.Api.Shared;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace DauChanDiSan.Api.Features.Experiences;

[ApiController, Route("api/trai-nghiem")]
public sealed class ExperiencesController(DauChanDiSanDbContext db, CurrentUser user) : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> List(int? diSanId, int? tinhThanhId, [FromQuery, StringLength(100)] string? q,
        [FromQuery, Range(1, 5000)] int trang = 1, CancellationToken ct = default)
    {
        var query = db.VwTraiNghiemCongKhais.AsNoTracking();
        if (diSanId is not null) query = query.Where(x => x.DiSanId == diSanId);
        if (tinhThanhId is not null) query = query.Where(x => x.TinhThanhId == tinhThanhId);
        if (!string.IsNullOrWhiteSpace(q)) query = query.Where(x => x.Ten.Contains(q) || x.MoTa.Contains(q));
        return Ok(await query.OrderBy(x => x.Ten).ThenBy(x => x.TraiNghiemId).ToPageAsync(trang, 20, ct));
    }

    [HttpGet("{slug}")]
    public async Task<IActionResult> Detail(string slug, CancellationToken ct)
    {
        var row = await db.VwTraiNghiemCongKhais.SingleOrDefaultAsync(x => x.Slug == slug, ct)
            ?? throw ApiFault.Missing("Trải nghiệm không khả dụng.");
        var now = DateTime.UtcNow;
        var slots = await db.VwLichTraiNghiems.Where(x => x.TraiNghiemId == row.TraiNghiemId && x.TrangThai == "MO"
            && x.BatDauUtc > now).OrderBy(x => x.BatDauUtc).Take(60).ToListAsync(ct);
        var media = await db.MediaTraiNghiems.AsNoTracking().Where(x => x.TraiNghiemId == row.TraiNghiemId)
            .OrderBy(x => x.ThuTu).ToListAsync(ct);
        return Ok(new { traiNghiem = row, lich = slots, media });
    }

    private IQueryable<DanhGiaTraiNghiem> VisibleReviews(int id) => db.DanhGiaTraiNghiems.AsNoTracking()
        .Where(x => x.TraiNghiemId == id && x.CongKhai && x.TrangThaiYeuCau == "DA_THAM_GIA");

    [HttpGet("{id:int}/danh-gia/tong-quan")]
    public async Task<IActionResult> ReviewSummary(int id, CancellationToken ct)
    {
        await EnsurePublic(id, ct);
        var groups = await VisibleReviews(id).GroupBy(x => x.SoSao)
            .Select(g => new { soSao = g.Key, soLuong = g.Count(), coMedia = g.Count(x => (x.AnhPath != null && !x.AnhPath.StartsWith("demo/")) || (x.VideoPath != null && !x.VideoPath.StartsWith("demo/"))) })
            .ToListAsync(ct);
        return Ok(groups);
    }

    [HttpGet("{id:int}/danh-gia")]
    public async Task<IActionResult> Reviews(int id, [FromQuery, Range(1, 5000)] int trang = 1, CancellationToken ct = default,
        [FromQuery, Range(1, 5)] int? sao = null, bool coMedia = false, bool cuNhat = false)
    {
        await EnsurePublic(id, ct);
        var query = VisibleReviews(id);
        if (sao.HasValue) query = query.Where(x => x.SoSao == sao);
        if (coMedia) query = query.Where(x => (x.AnhPath != null && !x.AnhPath.StartsWith("demo/")) || (x.VideoPath != null && !x.VideoPath.StartsWith("demo/")));
        var ordered = cuNhat ? query.OrderBy(x => x.TaoLucUtc) : query.OrderByDescending(x => x.TaoLucUtc);
        return Ok(await ordered.ThenBy(x => x.NguoiDungId).Skip((trang - 1) * 20).Take(20)
            .Select(x => new { x.SoSao, x.NoiDung, x.AnhPath, x.VideoPath, x.TaoLucUtc,
                tenNguoiViet = x.YeuCauThamGium.NguoiDung.HoTen, x.YeuCauThamGium.NguoiDung.AnhDaiDienPath })
            .ToListAsync(ct));
    }

    private IQueryable<YeuCauThamGium> Attended(int id) => db.YeuCauThamGia.Where(x =>
        x.TraiNghiemId == id && x.NguoiDungId == user.Id && x.TrangThai == "DA_THAM_GIA");

    [HttpGet("{id:int}/danh-gia/toi"), Authorize(Policy = Roles.Account)]
    [ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
    public async Task<IActionResult> MyReview(int id, CancellationToken ct)
    {
        await EnsurePublic(id, ct);
        var attended = await Attended(id).AnyAsync(ct);
        var review = await db.DanhGiaTraiNghiems.AsNoTracking().Where(x => x.TraiNghiemId == id && x.NguoiDungId == user.Id)
            .Select(x => new { x.SoSao, x.NoiDung, x.AnhPath, x.VideoPath, x.CongKhai, x.TaoLucUtc }).SingleOrDefaultAsync(ct);
        return Ok(new { daThamGia = attended, danhGia = review });
    }

    private static ApiFault ReviewHidden() => new(409, "Đánh giá đang được ẩn bởi quản trị viên; bạn không thể sửa hoặc xóa.");

    [HttpPut("{id:int}/danh-gia"), Authorize(Policy = Roles.Account)]
    public async Task<IActionResult> Review(int id, ReviewInput input, CancellationToken ct)
    {
        await EnsurePublic(id, ct);
        var request = await Attended(id).OrderByDescending(x => x.YeuCauId)
            .Select(x => (long?)x.YeuCauId).FirstOrDefaultAsync(ct)
            ?? throw new ApiFault(403, "Chỉ khách có vé đã tham gia mới được đánh giá.");
        var mine = db.DanhGiaTraiNghiems.Where(x => x.NguoiDungId == user.Id && x.TraiNghiemId == id);
        var old = await mine.AsNoTracking().Select(x => new { x.CongKhai, x.AnhPath, x.VideoPath }).SingleOrDefaultAsync(ct);
        if (old?.CongKhai == false) throw ReviewHidden();
        if (old?.AnhPath != input.AnhPath)
        {
            MediaValidation.RequireOwner(user.Id, input.AnhPath);
            MediaValidation.RequireKind(input.AnhPath, null);
        }
        if (old?.VideoPath != input.VideoPath)
        {
            MediaValidation.RequireOwner(user.Id, input.VideoPath);
            MediaValidation.RequireKind(null, input.VideoPath);
        }
        if (old is null)
        {
            db.DanhGiaTraiNghiems.Add(new DanhGiaTraiNghiem { NguoiDungId = user.Id, TraiNghiemId = id,
                YeuCauId = request, TrangThaiYeuCau = "DA_THAM_GIA", CongKhai = true,
                SoSao = input.SoSao, NoiDung = input.NoiDung, AnhPath = input.AnhPath, VideoPath = input.VideoPath });
            await db.SaveChangesAsync(ct);
        }
        else if (await mine.Where(x => x.CongKhai).ExecuteUpdateAsync(s => s
            .SetProperty(x => x.SoSao, input.SoSao).SetProperty(x => x.NoiDung, input.NoiDung)
            .SetProperty(x => x.AnhPath, input.AnhPath).SetProperty(x => x.VideoPath, input.VideoPath), ct) == 0)
            throw new ApiFault(409, "Đánh giá vừa thay đổi. Hãy tải lại trước khi sửa.");
        return NoContent();
    }

    [HttpDelete("{id:int}/danh-gia"), Authorize(Policy = Roles.Account)]
    public async Task<IActionResult> DeleteOwnReview(int id, CancellationToken ct)
    {
        var mine = db.DanhGiaTraiNghiems.Where(x => x.TraiNghiemId == id && x.NguoiDungId == user.Id);
        if (await mine.Where(x => x.CongKhai).ExecuteDeleteAsync(ct) == 0 && await mine.AnyAsync(ct))
            throw ReviewHidden();
        return NoContent();
    }

    private async Task EnsurePublic(int id, CancellationToken ct)
    {
        if (!await db.VwTraiNghiemCongKhais.AnyAsync(x => x.TraiNghiemId == id, ct))
            throw ApiFault.Missing("Trải nghiệm không khả dụng.");
    }
}

[ApiController, Route("api/yeu-cau-tham-gia"), Authorize(Policy = Roles.Account)]
public sealed class BookingsController(DauChanDiSanDbContext db, SqlProcedures sql, CurrentUser user) : ControllerBase
{
    [HttpPost]
    public async Task<IActionResult> Create(BookingInput input, CancellationToken ct)
    {
        var result = (await sql.RunAsync("dbo.usp_TaoYeuCauThamGia", ct,
            ("NguoiDungId", user.Id), ("LichTraiNghiemId", input.LichTraiNghiemId), ("SoNguoi", input.SoNguoi),
            ("MaYeuCau", input.MaYeuCau), ("GhiChu", input.GhiChu))).Single();
        return Ok(result);
    }

    [HttpGet("toi")]
    public Task<List<BookingDto>> Mine(
        [Range(1, 5000)] int trang = 1,
        [OneOf("CHO_XAC_NHAN", "DA_XAC_NHAN", "DA_THAM_GIA", "TU_CHOI", "DA_HUY")] string? trangThai = null,
        CancellationToken ct = default) =>
        ReadBookings(status: trangThai).Skip((trang - 1) * 30).Take(30).ToListAsync(ct);

    [HttpGet("toi/thong-ke")]
    public Task<List<BookingCountDto>> MyCounts(CancellationToken ct) =>
        db.YeuCauThamGia.AsNoTracking()
            .Where(b => b.NguoiDungId == user.Id)
            .GroupBy(b => b.TrangThai)
            .Select(g => new BookingCountDto(g.Key, g.Count()))
            .ToListAsync(ct);

    [HttpGet("{id:long}")]
    public async Task<BookingDto> Detail(long id, CancellationToken ct) =>
        await ReadBookings(id).SingleOrDefaultAsync(ct)
        ?? throw ApiFault.Missing("Không tìm thấy yêu cầu tham gia.");

    private IQueryable<BookingDto> ReadBookings(long? id = null, string? status = null) =>
        from b in db.YeuCauThamGia.AsNoTracking()
        join e in db.TraiNghiems on b.TraiNghiemId equals e.TraiNghiemId
        // Keep historical bookings even if a listing is withdrawn. Only surface currently public contact and media.
        join listing in db.VwTraiNghiemCongKhais on e.TraiNghiemId equals listing.TraiNghiemId into listings
        from published in listings.DefaultIfEmpty()
        join place in db.VwDiSanCongKhais on e.DiSanId equals place.DiSanId into places
        from heritage in places.DefaultIfEmpty()
        where b.NguoiDungId == user.Id
            && (id == null || b.YeuCauId == id)
            && (status == null || b.TrangThai == status)
        orderby b.YeuCauId descending
        select new BookingDto(
            b.YeuCauId, b.TraiNghiemId, e.Ten, b.LichTraiNghiemId,
            b.LichTraiNghiem.BatDauUtc, b.SoNguoi, b.DonGiaDuKien, b.TrangThai, b.GhiChu, b.TaoLucUtc,
            b.TrangThai == "DA_THAM_GIA" ? published!.Slug : null,
            b.LichTraiNghiem.KetThucUtc, (short?)published!.ThoiLuongPhut, published.DiaDiemTapTrung,
            published.TenDoiTac, published.DienThoai, heritage!.Ten, heritage.TinhThanh,
            published.Slug, published.AnhBiaPath, heritage.Slug, heritage.AnhBiaPath,
            b.XuLyLucUtc,
            db.DanhGiaTraiNghiems
                .Where(r => r.TraiNghiemId == b.TraiNghiemId && r.NguoiDungId == user.Id)
                .Select(r => (byte?)r.SoSao)
                .FirstOrDefault());

    [HttpPut("{id:long}/trang-thai")]
    public async Task<IActionResult> Status(long id, BookingStatusInput input, CancellationToken ct)
    {
        var result = (await sql.RunAsync("dbo.usp_DoiTrangThaiYeuCau", ct, ("NguoiXuLyId", user.Id),
            ("YeuCauId", id), ("TrangThaiMoi", input.TrangThaiMoi))).Single();
        return Ok(result);
    }
}
