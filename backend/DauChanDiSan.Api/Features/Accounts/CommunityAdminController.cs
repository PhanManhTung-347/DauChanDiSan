using System.ComponentModel.DataAnnotations;
using DauChanDiSan.Api.Data;
using DauChanDiSan.Api.Shared;
using DauChanDiSan.Api.Shared.DTOs;
using DauChanDiSan.Api.Validation;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace DauChanDiSan.Api.Features.Accounts;

public sealed record AdminChallengeInput(
    [Required, StringLength(160)] string Ten, [Required, StringLength(600)] string MoTa,
    [Required, OneOf("CHECK_IN", "KIEN_THUC", "TINH_THANH", "TRAI_NGHIEM", "NHAT_KY", "DONG_GOP")] string Loai,
    int? DiSanId, int? TinhThanhId, int? LoaiDiSanId, int? TraiNghiemId,
    [Range(1, 1000)] int MucTieu, [Range(0, 100)] int DiemThuong, [StringLength(120)] string? TenHuyHieu,
    DateTimeOffset? BatDauUtc, DateTimeOffset? KetThucUtc, bool HoatDong = true);

public sealed record ChallengeVisibilityInput([Required] bool? HoatDong);
public sealed record RevokePointsInput([Range(1, int.MaxValue)] int NguoiDungId,
    [Required, OneOf("CHECK_IN", "TINH_THANH", "TRAI_NGHIEM", "KIEN_THUC", "DONG_GOP", "THU_THACH")] string Loai,
    [Required] long? NguonId, [Required, StringLength(500)] string LyDo);

[ApiController, Route("api/quan-tri"), Authorize(Roles = Roles.Admin)]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class CommunityAdminController(DauChanDiSanDbContext db, SqlProcedures sql, CurrentUser user) : ControllerBase
{
    [HttpGet("thu-thach")]
    public async Task<IActionResult> Challenges(CancellationToken ct) => Ok(await sql.QueryAsync("""
        SELECT t.ThuThachId,t.Ten,t.MoTa,t.Loai,t.DiSanId,t.TinhThanhId,t.LoaiDiSanId,t.TraiNghiemId,
               t.MucTieu,t.DiemThuong,t.TenHuyHieu,t.BatDauUtc,t.KetThucUtc,t.HoatDong,
               COALESCE(d.Ten,p.Ten,l.Ten,e.Ten) AS TenPhamVi,
               COALESCE(a.SoThamGia,0) AS SoThamGia,COALESCE(a.SoHoanThanh,0) AS SoHoanThanh
        FROM dbo.ThuThach t
        LEFT JOIN dbo.DiSan d ON d.DiSanId=t.DiSanId
        LEFT JOIN dbo.TinhThanh p ON p.TinhThanhId=t.TinhThanhId
        LEFT JOIN dbo.LoaiDiSan l ON l.LoaiDiSanId=t.LoaiDiSanId
        LEFT JOIN dbo.TraiNghiem e ON e.TraiNghiemId=t.TraiNghiemId
        LEFT JOIN (SELECT ThuThachId,COUNT(*) AS SoThamGia,COUNT(HoanThanhLucUtc) AS SoHoanThanh
                   FROM dbo.vw_TienDoThuThach WHERE SoDaDat>0 GROUP BY ThuThachId) a ON a.ThuThachId=t.ThuThachId
        ORDER BY t.ThuThachId DESC;
        """, ct));

    [HttpGet("thu-thach/pham-vi")]
    public async Task<IActionResult> Scopes(CancellationToken ct) => Ok(new
    {
        diSanId = await db.DiSans.OrderBy(x => x.Ten).Select(x => new { id = x.DiSanId, x.Ten }).ToListAsync(ct),
        tinhThanhId = await db.TinhThanhs.OrderBy(x => x.Ten).Select(x => new { id = x.TinhThanhId, x.Ten }).ToListAsync(ct),
        loaiDiSanId = await db.LoaiDiSans.OrderBy(x => x.Ten).Select(x => new { id = x.LoaiDiSanId, x.Ten }).ToListAsync(ct),
        traiNghiemId = await db.TraiNghiems.OrderBy(x => x.Ten).Select(x => new { id = x.TraiNghiemId, x.Ten }).ToListAsync(ct)
    });

    [HttpPost("thu-thach")]
    public async Task<IActionResult> CreateChallenge(AdminChallengeInput input, CancellationToken ct)
    {
        var start = (input.BatDauUtc ?? DateTimeOffset.UtcNow).ToUniversalTime();
        var end = input.KetThucUtc?.ToUniversalTime();
        if (start == default || end?.ToUnixTimeMilliseconds() <= start.ToUnixTimeMilliseconds())
            throw ApiFault.Invalid("Thời gian kết thúc phải sau thời gian bắt đầu.");
        if (input.DiemThuong is > 0 and < 20 || (input.Loai == "NHAT_KY" && input.DiemThuong != 0))
            throw ApiFault.Invalid("Điểm thưởng phải là 0 hoặc từ 20 đến 100. Thử thách nhật ký không cộng điểm.");

        var filters = new[] { input.DiSanId, input.TinhThanhId, input.LoaiDiSanId, input.TraiNghiemId };
        if (filters.Count(x => x.HasValue) > 1)
            throw ApiFault.Invalid("Chỉ được chọn một phạm vi cho thử thách.");
        if ((input.DiSanId.HasValue || input.TraiNghiemId.HasValue) && input.MucTieu != 1)
            throw ApiFault.Invalid("Mục tiêu phải là 1 khi chọn một di sản hoặc trải nghiệm cụ thể.");
        var validScope = input.Loai switch
        {
            "CHECK_IN" or "KIEN_THUC" => input.TraiNghiemId is null,
            "TRAI_NGHIEM" => input.DiSanId is null && input.LoaiDiSanId is null,
            _ => filters.All(x => x is null)
        };
        if (!validScope) throw ApiFault.Invalid("Phạm vi không phù hợp với loại thử thách.");
        if ((input.DiSanId is int site && !await db.DiSans.AnyAsync(x => x.DiSanId == site, ct)) ||
            (input.TinhThanhId is int province && !await db.TinhThanhs.AnyAsync(x => x.TinhThanhId == province, ct)) ||
            (input.LoaiDiSanId is int category && !await db.LoaiDiSans.AnyAsync(x => x.LoaiDiSanId == category, ct)) ||
            (input.TraiNghiemId is int activity && !await db.TraiNghiems.AnyAsync(x => x.TraiNghiemId == activity, ct)))
            throw ApiFault.Invalid("Phạm vi đã chọn không tồn tại.");

        var created = await sql.QueryAsync("""
            INSERT dbo.ThuThach(Ten,MoTa,Loai,DiSanId,TinhThanhId,LoaiDiSanId,TraiNghiemId,
                MucTieu,DiemThuong,TenHuyHieu,BatDauUtc,KetThucUtc,HoatDong)
            VALUES(@Name,@Description,@Type,@Site,@Province,@Category,@Activity,
                @Target,@Points,@Badge,@Start,@End,@Active);
            SELECT CONVERT(int,SCOPE_IDENTITY()) AS ThuThachId;
            """, ct, ("Name", input.Ten.Trim()), ("Description", input.MoTa.Trim()), ("Type", input.Loai),
            ("Site", input.DiSanId), ("Province", input.TinhThanhId), ("Category", input.LoaiDiSanId),
            ("Activity", input.TraiNghiemId), ("Target", input.MucTieu), ("Points", input.DiemThuong),
            ("Badge", string.IsNullOrWhiteSpace(input.TenHuyHieu) ? null : input.TenHuyHieu.Trim()),
            ("Start", start), ("End", end), ("Active", input.HoatDong));
        return StatusCode(201, created.Single());
    }

    [HttpPut("thu-thach/{id:int}/hoat-dong")]
    public async Task<IActionResult> SetActive(int id, ChallengeVisibilityInput input, CancellationToken ct)
    {
        // The AFTER UPDATE trigger owns suspension intervals. Never edit rules or award history here.
        var result = await sql.QueryAsync("""
            UPDATE dbo.ThuThach SET HoatDong=@Active WHERE ThuThachId=@Id AND HoatDong<>@Active;
            SELECT ThuThachId FROM dbo.ThuThach WHERE ThuThachId=@Id;
            """, ct, ("Active", input.HoatDong), ("Id", id));
        if (result.Count == 0) throw ApiFault.Missing("Không tìm thấy thử thách.");
        return NoContent();
    }

    [HttpGet("so-diem")]
    public async Task<IActionResult> Ledger([FromQuery, StringLength(120)] string? q,
        [FromQuery, OneOf("CHECK_IN", "TINH_THANH", "TRAI_NGHIEM", "KIEN_THUC", "DONG_GOP", "THU_THACH")] string? loai,
        [FromQuery] bool? daThuHoi, [FromQuery, Range(1, 5000)] int trang = 1, CancellationToken ct = default)
    {
        const int size = 30;
        // Return bigint source keys as strings to avoid losing precision in the browser.
        var rows = await sql.QueryAsync("""
            WITH Events AS (
                SELECT s.NguoiDungId,n.HoTen,s.Loai,s.NguonId,s.LyDo,s.Diem,s.LucUtc,s.ThuHoiLucUtc,s.LyDoThuHoi
                FROM dbo.vw_SoDiem s JOIN dbo.NguoiDung n ON n.NguoiDungId=s.NguoiDungId
                WHERE (@Q IS NULL OR n.NguoiDungId=TRY_CONVERT(int,@Q) OR CHARINDEX(@Q,n.HoTen)>0 OR CHARINDEX(@Q,n.Email)>0)
                  AND (@Type IS NULL OR s.Loai=@Type)
                  AND (@Revoked IS NULL OR (@Revoked=0 AND s.ThuHoiLucUtc IS NULL) OR (@Revoked=1 AND s.ThuHoiLucUtc IS NOT NULL))
            ), PageRows AS (
                SELECT * FROM Events ORDER BY LucUtc DESC,NguoiDungId,Loai,NguonId
                OFFSET @Skip ROWS FETCH NEXT @Take ROWS ONLY
            )
            SELECT t.Tong,p.NguoiDungId,p.HoTen,p.Loai,CONVERT(varchar(20),p.NguonId) AS NguonId,
                   p.LyDo,p.Diem,p.LucUtc,p.ThuHoiLucUtc,p.LyDoThuHoi
            FROM (SELECT COUNT(*) AS Tong FROM Events) t LEFT JOIN PageRows p ON 1=1
            ORDER BY p.LucUtc DESC,p.NguoiDungId,p.Loai,p.NguonId;
            """, ct, ("Q", string.IsNullOrWhiteSpace(q) ? null : q.Trim()), ("Type", loai), ("Revoked", daThuHoi),
            ("Skip", (trang - 1) * size), ("Take", size));
        var total = (int)rows[0]["Tong"]!;
        if (rows[0]["NguoiDungId"] is null) rows.Clear();
        foreach (var row in rows) row.Remove("Tong");
        return Ok(new PageResult<Dictionary<string, object?>>(total, trang, size, rows));
    }

    [HttpPost("so-diem/thu-hoi")]
    public async Task<IActionResult> Revoke(RevokePointsInput input, CancellationToken ct)
    {
        // Serialize for this member: revoking check-in evidence may invalidate other events too.
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        await sql.QueryAsync("SELECT NguoiDungId FROM dbo.NguoiDung WITH (UPDLOCK,HOLDLOCK) WHERE NguoiDungId=@User;",
            ct, ("User", input.NguoiDungId));
        var result = await sql.QueryAsync("""
            INSERT dbo.ThuHoiDiem(NguoiDungId,Loai,NguonId,QuanTriId,LyDo)
            SELECT @User,@Type,@Source,@Admin,@Reason
            WHERE EXISTS (SELECT 1 FROM dbo.vw_SoDiem WHERE NguoiDungId=@User AND Loai=@Type AND NguonId=@Source
                          AND ThuHoiLucUtc IS NULL AND Diem>0)
              AND NOT EXISTS (SELECT 1 FROM dbo.ThuHoiDiem WITH (UPDLOCK,HOLDLOCK)
                              WHERE NguoiDungId=@User AND Loai=@Type AND NguonId=@Source);
            SELECT @@ROWCOUNT AS Added;
            """, ct, ("User", input.NguoiDungId), ("Type", input.Loai), ("Source", input.NguonId),
            ("Admin", user.Id), ("Reason", input.LyDo.Trim()));
        if (result.Single()["Added"] is not 1)
            throw new ApiFault(409, "Khoản điểm không tồn tại, đã bị thu hồi hoặc không còn đủ điều kiện.");
        await transaction.CommitAsync(ct);
        return NoContent();
    }
}
