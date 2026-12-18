using DauChanDiSan.Api.Data.Entities;
using DauChanDiSan.Api.Features.Trips.DTOs;
using DauChanDiSan.Api.Shared;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace DauChanDiSan.Api.Features.Trips;

public sealed partial class TripsController
{
    [HttpPut("{id:long}/trang-thai")]
    public async Task<IActionResult> Status(long id, TripStatusInput input, CancellationToken ct)
    {
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var trip = await LockTrip(id, input.PhienBan, ct);
        await RequireTransition(trip, input.TrangThai, null, ct);
        trip.TrangThai = input.TrangThai;
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return Ok(new { trip.HanhTrinhId, trip.TrangThai, trip.PhienBan });
    }

    [HttpPut("{id:long}/diem/{pointId:long}/tien-do")]
    public async Task<IActionResult> Progress(long id, long pointId, TripProgressInput input, CancellationToken ct)
    {
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var trip = await LockTrip(id, input.PhienBan, ct);
        if (trip.TrangThai != "DANG_DI")
            throw new ApiFault(409, "Chỉ có thể ghi nhận điểm đến khi hành trình đang diễn ra.");
        if (input.CheckInId is <= 0 || (input.CheckInId.HasValue && input.TrangThai != "XAC_THUC"))
            throw ApiFault.Invalid("Mã check-in chỉ dùng để xác thực điểm di sản.");

        var stop = (await sql.QueryAsync("""
            SELECT td.TrangThaiDiem, td.CheckInId, p.DiSanId, p.NgayDuKien
            FROM dbo.DiemHanhTrinh p
            JOIN dbo.vw_TienDoDiemHanhTrinh td ON td.DiemHanhTrinhId = p.DiemHanhTrinhId
            WHERE p.HanhTrinhId = @Id AND p.DiemHanhTrinhId = @Point;
            """, ct, ("Id", id), ("Point", pointId))).SingleOrDefault()
            ?? throw ApiFault.Missing("Không tìm thấy điểm trong hành trình.");
        var current = (string)stop["TrangThaiDiem"]!;
        var checkInId = (long?)stop["CheckInId"];
        if (current == "XAC_THUC" && (input.TrangThai != current ||
            (input.CheckInId.HasValue && input.CheckInId != checkInId)))
            throw new ApiFault(409, "Không thể thay thế hoặc xóa xác thực đã ghi nhận.");

        if (current != input.TrangThai)
        {
            if (input.TrangThai == "XAC_THUC")
            {
                if (stop["DiSanId"] is not int placeId)
                    throw ApiFault.Invalid("Chỉ điểm di sản mới có thể xác thực bằng check-in GPS.");
                checkInId = await AttachGps(id, placeId, (DateOnly)stop["NgayDuKien"]!, input.CheckInId, ct);
            }
            await sql.QueryAsync("""
                UPDATE dbo.DiemHanhTrinh
                SET TrangThaiDiem = @Status, CheckInId = @CheckIn,
                    GhiNhanLucUtc = CASE WHEN @Status = 'CHUA_DEN' THEN NULL
                                         WHEN @Status = 'XAC_THUC' THEN (SELECT ThoiGianUtc FROM dbo.CheckInDiSan WHERE CheckInId = @CheckIn)
                                         ELSE SYSUTCDATETIME() END
                WHERE HanhTrinhId = @Id AND DiemHanhTrinhId = @Point;
                """, ct, ("Status", input.TrangThai), ("CheckIn", checkInId), ("Id", id), ("Point", pointId));
            // A stop mutation advances the same rowversion as an edit of the plan.
            db.Entry(trip).Property(x => x.TrangThai).IsModified = true;
            await db.SaveChangesAsync(ct);
        }
        await tx.CommitAsync(ct);
        return Ok(new { trip.HanhTrinhId, diemHanhTrinhId = pointId, trangThaiDiem = input.TrangThai, checkInId, trip.PhienBan });
    }

    private async Task<long> AttachGps(long tripId, int placeId, DateOnly planned, long? requested, CancellationToken ct)
    {
        // CheckInDiSan is GPS-validated and immutable. Never substitute another receipt for an explicit ID.
        var receipt = (await sql.QueryAsync("""
            SELECT TOP (1) c.CheckInId, a.HanhTrinhId, p.DiemHanhTrinhId
            FROM dbo.CheckInDiSan c
            LEFT JOIN dbo.HanhTrinhCheckIn a ON a.CheckInId = c.CheckInId
            LEFT JOIN dbo.DiemHanhTrinh p ON p.CheckInId = c.CheckInId
            WHERE c.NguoiDungId = @User AND c.DiSanId = @Place
              AND c.NgayDiaPhuong IN (@Planned, CONVERT(date, DATEADD(MINUTE, 420, SYSUTCDATETIME())))
              AND (@Requested IS NULL OR c.CheckInId = @Requested)
            ORDER BY CASE WHEN p.DiemHanhTrinhId IS NOT NULL OR a.HanhTrinhId <> @Trip THEN 1 ELSE 0 END,
                     CASE WHEN c.NgayDiaPhuong = @Planned THEN 0 ELSE 1 END;
            """, ct, ("User", user.Id), ("Place", placeId), ("Planned", planned), ("Requested", requested), ("Trip", tripId)))
            .SingleOrDefault() ?? throw ApiFault.Invalid("Cần check-in GPS của bạn tại di sản này hôm nay hoặc đúng ngày dự kiến.");
        if (receipt["DiemHanhTrinhId"] is not null || (receipt["HanhTrinhId"] is long other && other != tripId))
            throw new ApiFault(409, "Check-in này đã được dùng cho một điểm hoặc hành trình khác.");
        var checkInId = (long)receipt["CheckInId"]!;
        // Procedure locks the unique CheckInId and joins the outer transaction; a racing attach cannot transfer it.
        await sql.RunAsync("dbo.usp_GanCheckInVaoHanhTrinh", ct, ("NguoiDungId", user.Id),
            ("HanhTrinhId", tripId), ("CheckInId", checkInId));
        return checkInId;
    }

    private async Task<HanhTrinh> LockTrip(long id, byte[] version, CancellationToken ct)
    {
        var trip = await db.HanhTrinhs.FromSqlInterpolated(
                $"SELECT * FROM dbo.HanhTrinh WITH (UPDLOCK,HOLDLOCK) WHERE HanhTrinhId={id} AND NguoiDungId={user.Id}")
            .SingleOrDefaultAsync(ct) ?? throw ApiFault.Missing("Hành trình không tồn tại.");
        if (!trip.PhienBan.AsSpan().SequenceEqual(version))
            throw new ApiFault(409, "Hành trình đã đổi. Hãy tải lại trước khi sửa.");
        return trip;
    }

    private async Task RequireTransition(HanhTrinh trip, string target, int? newCount, CancellationToken ct)
    {
        if (trip.TrangThai != target && (trip.TrangThai, target) is not
            (("LEN_KE_HOACH", "DANG_DI" or "DA_HUY") or ("DANG_DI", "HOAN_THANH" or "DA_HUY") or ("DA_HUY", "LEN_KE_HOACH")))
            throw new ApiFault(409, "Không thể chuyển hành trình sang trạng thái này.");
        if (target == "DANG_DI" && !(newCount.HasValue ? newCount.Value > 0 :
            await db.DiemHanhTrinhs.AnyAsync(p => p.HanhTrinhId == trip.HanhTrinhId, ct)))
            throw ApiFault.Invalid("Hành trình đang đi phải có ít nhất một điểm đến.");
    }
}
