using DauChanDiSan.Api.Data.Entities;
using DauChanDiSan.Api.Features.Trips.DTOs;
using DauChanDiSan.Api.Helpers;
using DauChanDiSan.Api.Shared;

namespace DauChanDiSan.Api.Features.Trips;

public sealed partial class TripsController
{
    private sealed record ExistingStop(long Id, int Day, short Order, TimeOnly? Time, int? Heritage, int? Experience, int? Service)
    {
        public bool Matches(TripPoint point) =>
            Heritage == point.DiSanId && Experience == point.TraiNghiemId && Service == point.DichVuId;
    }

    private async Task<string> ResolvePlan(HanhTrinh trip, List<TripPoint> points, CancellationToken ct)
    {
        var existing = (await sql.QueryAsync("""
            SELECT DiemHanhTrinhId, NgayDuKien, ThuTu, GioDuKien, DiSanId, TraiNghiemId, DichVuId
            FROM dbo.DiemHanhTrinh WITH (UPDLOCK,HOLDLOCK) WHERE HanhTrinhId = @Id;
            """, ct, ("Id", trip.HanhTrinhId)))
            .Select(p => new ExistingStop((long)p["DiemHanhTrinhId"]!,
                ((DateOnly)p["NgayDuKien"]!).DayNumber - trip.NgayBatDau.DayNumber + 1, (short)p["ThuTu"]!,
                p["GioDuKien"] is TimeSpan time ? TimeOnly.FromTimeSpan(time) : null,
                (int?)p["DiSanId"], (int?)p["TraiNghiemId"], (int?)p["DichVuId"]))
            .ToDictionary(p => p.Id);

        // Explicit IDs are authoritative. Never move progress or journals to a different destination.
        foreach (var point in points)
            if (point.DiemHanhTrinhId is long id && (!existing.Remove(id, out var prior) || !prior.Matches(point)))
                throw ApiFault.Invalid("Mã điểm đến bị trùng, không thuộc hành trình hoặc không khớp địa điểm.");

        if (points.Any(p => p.DiemHanhTrinhId.HasValue) || existing.Count == 0)
            return TripPlanJson.Encode(points);

        // Legacy plans omit all IDs. Reserve the closest matches first for repeated visits;
        // each saved stop can be retained only once, never just by occupying its old slot.
        var resolved = points.ToArray();
        var candidates = from point in points.Select((value, index) => (value, index))
                         from old in existing.Values
                         where old.Matches(point.value)
                         orderby old.Day == point.value.Ngay descending, old.Time == point.value.Gio descending,
                                 old.Order == point.value.ThuTu descending, old.Id, point.index
                         select (point.index, old.Id);
        foreach (var (index, id) in candidates.ToArray())
            if (resolved[index].DiemHanhTrinhId is null && existing.Remove(id))
                resolved[index] = resolved[index] with { DiemHanhTrinhId = id };
        return TripPlanJson.Encode(resolved);
    }

    private Task ApplyPlan(long id, DateOnly start, string plan, CancellationToken ct) => sql.QueryAsync("""
        DECLARE @Stops TABLE (
            Id bigint, NgayDuKien date, ThuTu smallint, DiSanId int, TraiNghiemId int, DichVuId int,
            Gio time(0), GhiChu nvarchar(500), DonGiaVnd decimal(14,0), SoLuongTinhGia int, DonViTinhGia varchar(16)
        );
        INSERT @Stops
        SELECT Id, DATEADD(DAY, Ngay-1, @Start), ThuTu, DiSanId, TraiNghiemId, DichVuId,
               Gio, GhiChu, DonGiaVnd, SoLuongTinhGia, DonViTinhGia
        FROM OPENJSON(@Plan, '$.diem') WITH (
            Id bigint '$.diemHanhTrinhId', Ngay int '$.ngay', ThuTu smallint '$.thuTu', DiSanId int '$.diSanId',
            TraiNghiemId int '$.traiNghiemId', DichVuId int '$.dichVuId', Gio time(0) '$.gio',
            GhiChu nvarchar(500) '$.ghiChu', DonGiaVnd decimal(14,0) '$.donGiaVnd',
            SoLuongTinhGia int '$.soLuongTinhGia', DonViTinhGia varchar(16) '$.donViTinhGia'
        );

        DELETE p FROM dbo.DiemHanhTrinh p
        WHERE p.HanhTrinhId = @Id AND NOT EXISTS (SELECT 1 FROM @Stops s WHERE s.Id = p.DiemHanhTrinhId);

        -- One set-based update permits swaps under UNIQUE (HanhTrinhId, NgayDuKien, ThuTu).
        UPDATE p SET NgayDuKien = s.NgayDuKien, ThuTu = s.ThuTu, GioDuKien = s.Gio, GhiChu = s.GhiChu,
                     DonGiaDuKienVnd = s.DonGiaVnd, SoLuongTinhGia = s.SoLuongTinhGia, DonViTinhGia = s.DonViTinhGia
        FROM dbo.DiemHanhTrinh p JOIN @Stops s ON s.Id = p.DiemHanhTrinhId
        WHERE p.HanhTrinhId = @Id;

        INSERT dbo.DiemHanhTrinh (HanhTrinhId, NgayDuKien, ThuTu, DiSanId, TraiNghiemId, DichVuId,
                                   GioDuKien, GhiChu, DonGiaDuKienVnd, SoLuongTinhGia, DonViTinhGia)
        SELECT @Id, NgayDuKien, ThuTu, DiSanId, TraiNghiemId, DichVuId,
               Gio, GhiChu, DonGiaVnd, SoLuongTinhGia, DonViTinhGia
        FROM @Stops WHERE Id IS NULL;
        """, ct, ("Plan", plan), ("Id", id), ("Start", start));
}
