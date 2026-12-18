using System.Linq.Expressions;
using DauChanDiSan.Api.Data;
using DauChanDiSan.Api.Data.Entities;
using DauChanDiSan.Api.Extensions;
using DauChanDiSan.Api.Features.CheckIns.DTOs;
using DauChanDiSan.Api.Shared;
using DauChanDiSan.Api.Shared.DTOs;
using Microsoft.EntityFrameworkCore;

namespace DauChanDiSan.Api.Features.CheckIns.Repositories;

public sealed class CheckInRepository(DauChanDiSanDbContext db, SqlProcedures sql)
{
    public Task<PageResult<CheckInDto>> ListAsync(int ownerId, int page, bool photoOnly, string? query,
        CancellationToken ct, int? diSanId = null)
    {
        var items = Owned(ownerId);
        if (diSanId is int heritageId)
            items = items.Where(x => x.DiSanId == heritageId);
        if (photoOnly)
            items = items.Where(x => x.AnhPath != null && x.AnhPath != "" && !x.AnhPath.StartsWith("demo/"));
        if (!string.IsNullOrWhiteSpace(query))
        {
            var term = query.Trim();
            items = items.Where(x =>
                EF.Functions.Collate(x.DiSan.Ten, "Latin1_General_100_CI_AI_SC").Contains(term)
                || EF.Functions.Collate(x.DiSan.TinhThanh.Ten, "Latin1_General_100_CI_AI_SC").Contains(term)
                || (x.GhiChu != null && EF.Functions.Collate(x.GhiChu, "Latin1_General_100_CI_AI_SC").Contains(term)));
        }
        return items.OrderByDescending(x => x.CheckInId).ToPageAsync(page, 30, Projection, ct);
    }

    public async Task<CheckInDto> DetailAsync(int ownerId, long id, CancellationToken ct) =>
        await Owned(ownerId).Where(x => x.CheckInId == id).Select(Projection).SingleOrDefaultAsync(ct)
        ?? throw ApiFault.Missing("Không tìm thấy check-in.");

    public async Task<CheckInSummaryDto> SummaryAsync(int ownerId, CancellationToken ct)
    {
        var vnToday = DateOnly.FromDateTime(DateTime.UtcNow.AddHours(7));
        var owned = Owned(ownerId);
        var total = await owned.CountAsync(ct);
        var distinctPlaces = await owned.Select(x => x.DiSanId).Distinct().CountAsync(ct);
        var totalPublicPlaces = await db.VwDiSanCongKhais.AsNoTracking().CountAsync(ct);
        var distinctProvinces = await owned.Select(x => x.DiSan.TinhThanhId).Distinct().CountAsync(ct);
        var withPhoto = await owned.CountAsync(
            x => x.AnhPath != null && x.AnhPath != "" && !x.AnhPath.StartsWith("demo/"), ct);
        var today = await owned.Where(x => x.NgayDiaPhuong == vnToday)
            .OrderBy(x => x.DiSanId).Select(x => new CheckInTodayItemDto(x.DiSanId, x.CheckInId)).ToListAsync(ct);
        var lastUtc = total > 0 ? await owned.MaxAsync(x => (DateTime?)x.ThoiGianUtc, ct) : null;

        return new CheckInSummaryDto(total, distinctPlaces, totalPublicPlaces, distinctProvinces,
            withPhoto, today.Count, today.Select(x => x.DiSanId).ToList(), lastUtc, today);
    }

    public async Task<CheckInFootprintsDto> FootprintsAsync(int ownerId, CancellationToken ct)
    {
        var owned = Owned(ownerId);
        var totalCheckIns = await owned.CountAsync(ct);
        var totalPlaces = await owned.Select(x => x.DiSanId).Distinct().CountAsync(ct);

        var rows = await owned
            .OrderByDescending(x => x.ThoiGianUtc)
            .ThenByDescending(x => x.CheckInId)
            .Take(500)
            .Select(x => new
            {
                x.CheckInId,
                x.DiSanId,
                TenDiSan = x.DiSan.Ten,
                SlugDiSan = x.DiSan.TrangThai == "CONG_KHAI" ? x.DiSan.Slug : null,
                TinhThanh = x.DiSan.TinhThanh.Ten,
                LoaiDiSan = x.DiSan.LoaiDiSan.Ten,
                AnhBiaDiSan = x.DiSan.TrangThai == "CONG_KHAI" ? x.DiSan.AnhBiaPath : null,
                x.NgayDiaPhuong,
                x.ThoiGianUtc,
                x.KhoangCachM,
                x.BanKinhApDungM,
                x.GhiChu,
                x.AnhPath,
                x.TamViDo,
                x.TamKinhDo
            })
            .ToListAsync(ct);

        var points = rows
            .GroupBy(x => x.DiSanId)
            .Select(group =>
            {
                var latest = group.First();
                var earliest = group.Last();
                var latestPhoto = group.Select(x => x.AnhPath)
                    .FirstOrDefault(p => !string.IsNullOrWhiteSpace(p) && !p.StartsWith("demo/", StringComparison.OrdinalIgnoreCase));
                return new CheckInMapPointDto(
                    latest.DiSanId,
                    latest.TenDiSan,
                    latest.SlugDiSan,
                    latest.TinhThanh,
                    latest.LoaiDiSan,
                    latest.AnhBiaDiSan,
                    latest.TamViDo,
                    latest.TamKinhDo,
                    group.Count(),
                    earliest.NgayDiaPhuong,
                    latest.NgayDiaPhuong,
                    latest.ThoiGianUtc,
                    latest.CheckInId,
                    latestPhoto,
                    latest.GhiChu);
            })
            .OrderByDescending(x => x.LanCuoiUtc)
            .ToList();

        var trail = rows
            .Take(300)
            .OrderBy(x => x.ThoiGianUtc)
            .ThenBy(x => x.CheckInId)
            .Select(x => new CheckInTrailItemDto(
                x.CheckInId,
                x.DiSanId,
                x.TenDiSan,
                x.SlugDiSan,
                x.TinhThanh,
                x.NgayDiaPhuong,
                x.ThoiGianUtc,
                x.KhoangCachM,
                x.BanKinhApDungM,
                x.GhiChu,
                x.AnhPath,
                x.TamViDo,
                x.TamKinhDo))
            .ToList();

        return new CheckInFootprintsDto(totalPlaces, totalCheckIns, points, trail);
    }

    public async Task<IReadOnlyList<CheckInNearbyPlaceDto>> NearbyAsync(
        int ownerId, CheckInNearbyQuery query, CancellationToken ct)
    {
        var lat = Math.Round(query.ViDo, 6, MidpointRounding.AwayFromZero);
        var lng = Math.Round(query.KinhDo, 6, MidpointRounding.AwayFromZero);
        var rows = await sql.QueryAsync("""
            SELECT TOP (@GioiHan)
                d.DiSanId, d.Slug, d.Ten, d.TinhThanh, d.LoaiDiSan, d.DiaChi,
                d.ViDo, d.KinhDo, d.BanKinhCheckInM, d.SaiSoGpsToiDaM, d.AnhBiaPath,
                x.KhoangCachM,
                CASE WHEN x.KhoangCachM <= d.BanKinhCheckInM THEN CAST(1 AS bit) ELSE CAST(0 AS bit) END AS TrongBanKinh,
                CASE WHEN EXISTS (
                    SELECT 1 FROM dbo.CheckInDiSan c
                    WHERE c.NguoiDungId = @NguoiDungId AND c.DiSanId = d.DiSanId
                      AND c.NgayDiaPhuong = CONVERT(date, DATEADD(MINUTE, 420, SYSUTCDATETIME()))
                ) THEN CAST(1 AS bit) ELSE CAST(0 AS bit) END AS DaCheckInHomNay
            FROM dbo.vw_DiSanCongKhai d
            CROSS APPLY (VALUES (dbo.fn_KhoangCachM(@ViDo, @KinhDo, d.ViDo, d.KinhDo))) x(KhoangCachM)
            WHERE x.KhoangCachM IS NOT NULL
              AND (@BanKinhM IS NULL OR x.KhoangCachM <= @BanKinhM)
            ORDER BY x.KhoangCachM, d.DiSanId;
            """, ct,
            ("NguoiDungId", ownerId),
            ("ViDo", lat),
            ("KinhDo", lng),
            ("BanKinhM", query.BanKinhM),
            ("GioiHan", query.GioiHan));

        return rows.Select(row => new CheckInNearbyPlaceDto(
            Convert.ToInt32(row["DiSanId"]!),
            (string)row["Slug"]!,
            (string)row["Ten"]!,
            (string)row["TinhThanh"]!,
            (string)row["LoaiDiSan"]!,
            (string)row["DiaChi"]!,
            Convert.ToDecimal(row["ViDo"]!),
            Convert.ToDecimal(row["KinhDo"]!),
            Convert.ToInt16(row["BanKinhCheckInM"]!),
            Convert.ToInt16(row["SaiSoGpsToiDaM"]!),
            row["AnhBiaPath"] as string,
            Convert.ToDecimal(row["KhoangCachM"]!),
            Convert.ToBoolean(row["TrongBanKinh"]!),
            Convert.ToBoolean(row["DaCheckInHomNay"]!))).ToList();
    }

    public async Task<CheckInEligibilityDto> EvaluateAsync(
        int ownerId, CheckInEligibilityQuery query, CancellationToken ct)
    {
        var lat = Math.Round(query.ViDo, 6, MidpointRounding.AwayFromZero);
        var lng = Math.Round(query.KinhDo, 6, MidpointRounding.AwayFromZero);
        var accuracy = Math.Round(query.SaiSoGpsM, 2, MidpointRounding.AwayFromZero);

        var rows = await sql.QueryAsync("""
            SELECT
                d.DiSanId, d.Ten, d.BanKinhCheckInM, d.SaiSoGpsToiDaM,
                dbo.fn_KhoangCachM(@ViDo, @KinhDo, d.ViDo, d.KinhDo) AS KhoangCachM,
                (
                    SELECT TOP (1) c.CheckInId FROM dbo.CheckInDiSan c
                    WHERE c.NguoiDungId = @NguoiDungId AND c.DiSanId = d.DiSanId
                      AND c.NgayDiaPhuong = CONVERT(date, DATEADD(MINUTE, 420, SYSUTCDATETIME()))
                ) AS CheckInHomNayId
            FROM dbo.vw_DiSanCongKhai d
            WHERE d.DiSanId = @DiSanId;
            """, ct,
            ("NguoiDungId", ownerId),
            ("DiSanId", query.DiSanId),
            ("ViDo", lat),
            ("KinhDo", lng));

        var row = rows.SingleOrDefault();
        if (row is null)
            return new CheckInEligibilityDto(
                query.DiSanId, null, false, null, null, null, accuracy,
                false, false, false, false, "Di sản hiện không mở check-in.");

        var name = (string)row["Ten"]!;
        var radius = Convert.ToInt16(row["BanKinhCheckInM"]!);
        var maxGps = Convert.ToInt16(row["SaiSoGpsToiDaM"]!);
        var distance = Convert.ToDecimal(row["KhoangCachM"]!);
        var todayCheckInId = row["CheckInHomNayId"] is null ? (long?)null : Convert.ToInt64(row["CheckInHomNayId"]);
        var alreadyToday = todayCheckInId.HasValue;
        var gpsOk = accuracy <= maxGps;
        var inRadius = distance <= radius;
        var valid = gpsOk && inRadius && !alreadyToday;

        var reason = !gpsOk
            ? $"Độ chính xác GPS chưa đạt ({Math.Ceiling(accuracy)} m > {maxGps} m). Hãy lấy lại vị trí ở nơi thông thoáng."
            : !inRadius
                ? $"Vị trí hiện cách tâm di sản {Math.Round(distance)} m, vượt bán kính check-in {radius} m."
                : alreadyToday
                    ? "Bạn đã check-in di sản này trong ngày hôm nay."
                    : null;

        return new CheckInEligibilityDto(
            query.DiSanId, name, true, distance, radius, maxGps, accuracy,
            inRadius, gpsOk, alreadyToday, valid, reason, todayCheckInId);
    }

    public async Task<CheckInReceipt> RecordAsync(int ownerId, CheckInInput input, CancellationToken ct)
    {
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var result = (await sql.RunAsync("dbo.usp_CheckInDiSan", ct, ("NguoiDungId", ownerId),
            ("DiSanId", input.DiSanId), ("MaYeuCau", input.MaYeuCau), ("ViDo", input.ViDo), ("KinhDo", input.KinhDo),
            ("SaiSoGpsM", input.SaiSoGpsM), ("GhiChu", input.GhiChu), ("AnhPath", input.AnhPath), ("VideoPath", input.VideoPath))).Single();
        var now = DateTime.UtcNow;
        var missions = await db.NhiemVus.FromSqlInterpolated($"""
                SELECT * FROM dbo.NhiemVu WITH (HOLDLOCK)
                WHERE CongKhai=1 AND Loai='DEM_DI_SAN' AND BatDauUtc<={now}
                  AND (KetThucUtc IS NULL OR KetThucUtc>{now})
                """)
            .OrderBy(x => x.NhiemVuId).Select(x => x.NhiemVuId).ToListAsync(ct);
        foreach (var mission in missions)
            await sql.RunAsync("dbo.usp_CapNhatTienDoNhiemVu", ct, ("NguoiDungId", ownerId),
                ("NhiemVuId", mission), ("TraKetQua", false));
        await tx.CommitAsync(ct);
        return new CheckInReceipt((long)result["CheckInId"]!, (int)result["DiSanId"]!,
            (DateTime)result["ThoiGianUtc"]!, (DateOnly?)result["NgayDiaPhuong"],
            (decimal)result["KhoangCachM"]!, (short)result["BanKinhApDungM"]!);
    }

    public Task AttachAsync(int ownerId, long id, long tripId, CancellationToken ct) =>
        sql.RunAsync("dbo.usp_GanCheckInVaoHanhTrinh", ct, ("NguoiDungId", ownerId),
            ("HanhTrinhId", tripId), ("CheckInId", id));

    private IQueryable<CheckInDiSan> Owned(int ownerId) =>
        db.CheckInDiSans.AsNoTracking().Where(x => x.NguoiDungId == ownerId);

    private static readonly Expression<Func<CheckInDiSan, CheckInDto>> Projection =
        x => new CheckInDto(
            x.CheckInId,
            x.DiSanId,
            x.DiSan.Ten,
            x.NgayDiaPhuong,
            x.ThoiGianUtc,
            x.KhoangCachM,
            x.GhiChu,
            x.AnhPath,
            x.VideoPath,
            x.DiSan.TrangThai == "CONG_KHAI" ? x.DiSan.Slug : null,
            x.DiSan.TinhThanh.Ten,
            x.DiSan.LoaiDiSan.Ten,
            x.DiSan.TrangThai == "CONG_KHAI" ? x.DiSan.AnhBiaPath : null,
            x.TamViDo,
            x.TamKinhDo,
            x.BanKinhApDungM,
            x.HanhTrinhCheckIns.Select(h => (long?)h.HanhTrinhId).FirstOrDefault());
}
