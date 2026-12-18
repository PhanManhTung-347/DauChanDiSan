using System.ComponentModel.DataAnnotations;
using DauChanDiSan.Api.Data;
using DauChanDiSan.Api.Shared;
using DauChanDiSan.Api.Validation;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace DauChanDiSan.Api.Features.Trips;

public sealed record AiFeedbackInput([Required] bool? HuuIch);
public sealed record AiIndexInput([Required] bool? HoatDong);
public sealed record AiFaqInput([Required, StringLength(300)] string CauHoi,
    [Required, StringLength(2000)] string TraLoi, [StringLength(1000), HttpUrl] string? UrlNguon,
    [Required] bool? HoatDong, [MinLength(8), MaxLength(8)] byte[]? PhienBan);

[ApiController, Route("api/ai/tin-nhan"), Authorize(Policy = Roles.Account)]
public sealed class AiFeedbackController(DauChanDiSanDbContext db, SqlProcedures sql, CurrentUser user) : ControllerBase
{
    [HttpPut("{id:long}/phan-hoi")]
    public async Task<IActionResult> Rate(long id, AiFeedbackInput input, CancellationToken ct)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        var owned = await sql.QueryAsync("""
            SELECT TinNhanAIId FROM dbo.TinNhanAI WITH (UPDLOCK,HOLDLOCK)
            WHERE TinNhanAIId=@Id AND NguoiDungId=@User AND Vai='ASSISTANT';
            """, ct, ("Id", id), ("User", user.Id));
        if (owned.Count == 0) throw ApiFault.Missing("Không tìm thấy câu trả lời của trợ lý.");

        await sql.QueryAsync("""
            UPDATE dbo.AiPhanHoi SET HuuIch=@Helpful WHERE TinNhanAiId=@Id;
            IF @@ROWCOUNT=0 INSERT dbo.AiPhanHoi(TinNhanAiId,HuuIch) VALUES(@Id,@Helpful);
            """, ct, ("Id", id), ("Helpful", input.HuuIch));
        await transaction.CommitAsync(ct);
        return NoContent();
    }
}

[ApiController, Route("api/quan-tri/ai"), Authorize(Roles = Roles.Admin)]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class AiManagementController(DauChanDiSanDbContext db, SqlProcedures sql) : ControllerBase
{
    [HttpGet("faq")]
    public async Task<IActionResult> Faqs(CancellationToken ct) => Ok(await sql.QueryAsync("""
        SELECT FaqId,CauHoi,TraLoi,UrlNguon,HoatDong,PhienBan FROM dbo.AiFAQ ORDER BY FaqId DESC;
        """, ct));

    [HttpPost("faq")]
    public async Task<IActionResult> Create(AiFaqInput input, CancellationToken ct)
    {
        var result = await sql.QueryAsync("""
            INSERT dbo.AiFAQ(CauHoi,TraLoi,UrlNguon,HoatDong)
            OUTPUT inserted.FaqId,inserted.PhienBan VALUES(@Question,@Answer,@Url,@Active);
            """, ct, ("Question", input.CauHoi.Trim()), ("Answer", input.TraLoi.Trim()),
            ("Url", input.UrlNguon?.Trim()), ("Active", input.HoatDong));
        return StatusCode(201, result.Single());
    }

    [HttpPut("faq/{id:int}")]
    public async Task<IActionResult> Edit(int id, AiFaqInput input, CancellationToken ct)
    {
        if (input.PhienBan is null) throw ApiFault.Invalid("Thiếu phiên bản câu hỏi.");
        var result = await sql.QueryAsync("""
            UPDATE dbo.AiFAQ SET CauHoi=@Question,TraLoi=@Answer,UrlNguon=@Url,HoatDong=@Active
            OUTPUT inserted.PhienBan WHERE FaqId=@Id AND PhienBan=@Version;
            """, ct, ("Question", input.CauHoi.Trim()), ("Answer", input.TraLoi.Trim()),
            ("Url", input.UrlNguon?.Trim()), ("Active", input.HoatDong), ("Id", id), ("Version", input.PhienBan));
        if (result.Count == 0) throw StaleFaq();
        return NoContent();
    }

    [HttpDelete("faq/{id:int}")]
    public async Task<IActionResult> Delete(int id, [FromQuery, Required, MinLength(8), MaxLength(8)] byte[] phienBan,
        CancellationToken ct)
    {
        var result = await sql.QueryAsync("""
            DELETE dbo.AiFAQ OUTPUT deleted.FaqId WHERE FaqId=@Id AND PhienBan=@Version;
            """, ct, ("Id", id), ("Version", phienBan));
        if (result.Count == 0) throw StaleFaq();
        return NoContent();
    }

    private static ApiFault StaleFaq() => new(409, "Câu hỏi đã thay đổi hoặc bị xóa. Hãy tải lại danh sách.");

    // Enumerate public content independently of the AI exclusions so a disabled source can be re-enabled.
    private const string PublicSources = """
        WITH Sources AS (
            SELECT 'DI_SAN' AS Loai,d.DiSanId AS NguonId,d.Ten AS TieuDe,d.Ten AS DiSan,d.TinhThanh,d.Slug,d.DiSanId
            FROM dbo.vw_DiSanCongKhai d
            UNION ALL
            SELECT 'TU_LIEU',t.TuLieuId,t.TieuDe,d.Ten,d.TinhThanh,d.Slug,d.DiSanId
            FROM dbo.TuLieuDiSan t JOIN dbo.vw_DiSanCongKhai d ON d.DiSanId=t.DiSanId
            WHERE t.CongKhai=1 AND t.DuyetLucUtc IS NOT NULL AND t.NguoiDuyetId IS NOT NULL
        )
        """;

    [HttpGet("nguon")]
    public async Task<IActionResult> Sources(CancellationToken ct) => Ok(await sql.QueryAsync(PublicSources + """
        SELECT s.*,CONVERT(bit,CASE WHEN a.NguonId IS NULL THEN 1 ELSE 0 END) AS HoatDong,
               CONVERT(bit,CASE WHEN p.NguonId IS NULL THEN 0 ELSE 1 END) AS TamDungTheoDiSan
        FROM Sources s LEFT JOIN dbo.AiNguonAn a ON a.Loai=s.Loai AND a.NguonId=s.NguonId
        LEFT JOIN dbo.AiNguonAn p ON s.Loai='TU_LIEU' AND p.Loai='DI_SAN' AND p.NguonId=s.DiSanId
        ORDER BY s.DiSan,s.Loai,s.NguonId;
        """, ct));

    [HttpPut("nguon/{loai}/{id:int}")]
    public async Task<IActionResult> Index([OneOf("DI_SAN", "TU_LIEU")] string loai, int id, AiIndexInput input,
        CancellationToken ct)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, ct);
        var source = await sql.QueryAsync(PublicSources + """
            SELECT NguonId FROM Sources WHERE Loai=@Type AND NguonId=@Id;
            """, ct, ("Type", loai), ("Id", id));
        if (source.Count == 0) throw ApiFault.Missing("Nguồn không tồn tại hoặc không còn công khai.");
        await sql.QueryAsync("""
            IF @Active=1
                DELETE dbo.AiNguonAn WHERE Loai=@Type AND NguonId=@Id;
            ELSE IF NOT EXISTS (SELECT 1 FROM dbo.AiNguonAn WITH (UPDLOCK,HOLDLOCK) WHERE Loai=@Type AND NguonId=@Id)
                INSERT dbo.AiNguonAn(Loai,NguonId) VALUES(@Type,@Id);
            """, ct, ("Type", loai), ("Id", id), ("Active", input.HoatDong));
        await transaction.CommitAsync(ct);
        return NoContent();
    }

    [HttpGet("thieu-thong-tin")]
    public async Task<IActionResult> Gaps(CancellationToken ct) => Ok(await sql.QueryAsync("""
        SELECT d.DiSanId,d.Ten,d.Slug,d.TinhThanh,missing.Thieu
        FROM dbo.vw_DiSanCongKhai d
        CROSS APPLY (SELECT CONCAT_WS(N', ',
            CASE WHEN NULLIF(TRIM(d.NoiDung),N'') IS NULL THEN N'Nội dung chi tiết' END,
            CASE WHEN NULLIF(TRIM(d.DiaChi),N'') IS NULL THEN N'Địa chỉ' END,
            CASE WHEN d.GiaVeThamKhao IS NULL THEN N'Giá vé' END,
            CASE WHEN d.ThoiLuongPhut IS NULL THEN N'Thời lượng' END,
            CASE WHEN NOT EXISTS (SELECT 1 FROM dbo.GioThamQuan g WHERE g.DiSanId=d.DiSanId) THEN N'Giờ mở cửa' END,
            CASE WHEN NOT EXISTS (SELECT 1 FROM dbo.TuLieuDiSan t WHERE t.DiSanId=d.DiSanId AND t.CongKhai=1)
                THEN N'Tư liệu công khai' END) AS Thieu) missing
        WHERE missing.Thieu<>N'' ORDER BY d.TinhThanh,d.Ten,d.DiSanId;
        """, ct));

    [HttpGet("thong-ke")]
    public async Task<IActionResult> Statistics([FromQuery, OneOf("NGAY", "THANG")] string ky = "NGAY",
        CancellationToken ct = default)
    {
        var today = DateTime.UtcNow.AddHours(7).Date;
        var monthly = ky == "THANG";
        var start = monthly ? new DateTime(today.Year, today.Month, 1).AddMonths(-11) : today.AddDays(-29);
        // Count votes on their own submission dates, including votes on older answers without telemetry.
        var rows = await sql.QueryAsync("""
            WITH Events AS (
                SELECT TaoLucUtc,YDinh,TrangThai,ThoiGianMs,NULL AS HuuIch FROM dbo.AiThongKe
                WHERE TaoLucUtc>=@Start AND TaoLucUtc<@End
                UNION ALL
                SELECT TaoLucUtc,NULL,NULL,NULL,HuuIch FROM dbo.AiPhanHoi
                WHERE TaoLucUtc>=@Start AND TaoLucUtc<@End
            ), Periods AS (
                SELECT *,CONVERT(char(10),DATEADD(hour,7,TaoLucUtc),23) AS Ngay FROM Events
            ), Buckets AS (
                SELECT *,LEFT(Ngay,CASE WHEN @Monthly=1 THEN 7 ELSE 10 END) AS Ky FROM Periods
            )
            SELECT Ky,YDinh,COUNT(TrangThai) AS CauHoi,
                COUNT(CASE WHEN TrangThai='HOI_LAI' THEN 1 END) AS HoiLai,
                COUNT(CASE WHEN TrangThai='THIEU_DU_LIEU' THEN 1 END) AS ThieuDuLieu,
                COUNT(CASE WHEN TrangThai='LOI' THEN 1 END) AS Loi,
                AVG(CONVERT(float,ThoiGianMs)) AS TrungBinhMs,
                COUNT(CASE WHEN HuuIch=1 THEN 1 END) AS HuuIch,
                COUNT(CASE WHEN HuuIch=0 THEN 1 END) AS KhongHuuIch
            FROM Buckets GROUP BY GROUPING SETS ((),(Ky),(YDinh))
            HAVING GROUPING(YDinh)=1 OR YDinh IS NOT NULL
            ORDER BY Ky DESC,CauHoi DESC,YDinh;
            """, ct, ("Start", start.AddHours(-7)), ("End", today.AddDays(1).AddHours(-7)), ("Monthly", monthly));
        // An empty range can yield no rows from GROUPING SETS on SQL Server.
        var total = rows.SingleOrDefault(x => x["Ky"] is null && x["YDinh"] is null);
        return Ok(new
        {
            tong = total ?? new Dictionary<string, object?>
            {
                ["CauHoi"] = 0, ["HoiLai"] = 0, ["ThieuDuLieu"] = 0, ["Loi"] = 0,
                ["TrungBinhMs"] = null, ["HuuIch"] = 0, ["KhongHuuIch"] = 0
            },
            theoKy = rows.Where(x => x["Ky"] is not null),
            theoYDinh = rows.Where(x => x["YDinh"] is not null).Select(x => new { yDinh = x["YDinh"], cauHoi = x["CauHoi"] })
        });
    }
}
