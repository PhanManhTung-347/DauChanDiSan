using System.ComponentModel.DataAnnotations;
using DauChanDiSan.Api.Data;
using DauChanDiSan.Api.Shared;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace DauChanDiSan.Api.Features.Experiences;

public sealed record PartnerApplication([Range(1, int.MaxValue)] int TinhThanhId,
    [Required, StringLength(160)] string Ten, [Required, EmailAddress, StringLength(254)] string Email,
    [Required, RegularExpression(@"[+0-9(). -]{6,24}")] string DienThoai,
    [Required, StringLength(250)] string DiaChi, [Required, StringLength(1000, MinimumLength = 20)] string MoTa);
public sealed record AdminPartnerApplication([Range(1, int.MaxValue)] int NguoiDungId,
    [Required] PartnerApplication HoSo, bool DaCoSuDongY);
public sealed record PartnerDecision(bool Duyet, [StringLength(500)] string? LyDo);

[ApiController, Route("api/don-doi-tac"), Authorize(Policy = Roles.Account)]
public sealed class PartnerApplicationsController(SqlProcedures sql, CurrentUser user) : ControllerBase
{
    [HttpGet("toi")]
    public async Task<IActionResult> Mine(CancellationToken ct) => Ok(await sql.QueryAsync("""
        SELECT TOP (30) DonId,Ten,TrangThai,LyDo,TaoLucUtc FROM dbo.DonDangKyDoiTac
        WHERE NguoiDungId=@Id ORDER BY DonId DESC;
        """, ct, ("Id", user.Id)));

    [HttpPost]
    public async Task<IActionResult> Apply(PartnerApplication input, CancellationToken ct)
    {
        if (!user.EmailVerified) throw ApiFault.Invalid("Cần xác minh email trước khi đăng ký đối tác.");
        return StatusCode(201, await Submit(user.Id, input, ct));
    }

    private async Task<Dictionary<string, object?>> Submit(int accountId, PartnerApplication input, CancellationToken ct) =>
        (await sql.RunAsync("dbo.usp_DangKyDoiTac", ct, ("NguoiDungId", accountId),
            ("TinhThanhId", input.TinhThanhId), ("Ten", input.Ten.Trim()), ("Email", input.Email.Trim()),
            ("DienThoai", input.DienThoai.Trim()), ("DiaChi", input.DiaChi.Trim()), ("MoTa", input.MoTa.Trim()))).Single();

    private const string MemberStatus = """
        CASE WHEN n.EmailDaXacMinh=0 OR NULLIF(TRIM(n.Email),N'') IS NULL THEN 'CHUA_XAC_MINH'
             WHEN EXISTS(SELECT 1 FROM dbo.NguoiDungVaiTro r WHERE r.NguoiDungId=n.NguoiDungId AND r.MaVaiTro='DOI_TAC') THEN 'DOI_TAC'
             WHEN EXISTS(SELECT 1 FROM dbo.DonDangKyDoiTac d WHERE d.NguoiDungId=n.NguoiDungId AND d.TrangThai='CHO_DUYET') THEN 'CHO_DUYET'
             ELSE 'HOP_LE' END AS TrangThai
        """;
    private const string ActiveMember = """
        n.HoatDong=1 AND n.NguoiDungId<>@AdminId
        AND EXISTS(SELECT 1 FROM dbo.NguoiDungVaiTro r WHERE r.NguoiDungId=n.NguoiDungId AND r.MaVaiTro='THANH_VIEN')
        AND NOT EXISTS(SELECT 1 FROM dbo.NguoiDungVaiTro r WHERE r.NguoiDungId=n.NguoiDungId AND r.MaVaiTro='QUAN_TRI')
        """;

    [HttpGet("/api/quan-tri/don-doi-tac/thanh-vien"), Authorize(Roles = Roles.Admin)]
    [ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
    public async Task<IActionResult> Applicants([FromQuery, StringLength(200)] string? q,
        [FromQuery, Range(1, 5000)] int trang = 1, CancellationToken ct = default)
    {
        const int size = 5;
        var term = q?.Trim().Replace('Đ', 'D').Replace('đ', 'd') ?? "";
        var rows = await sql.QueryAsync($"""
            WITH Members AS (
                SELECT n.NguoiDungId,n.HoTen,n.Email,{MemberStatus}
                FROM dbo.NguoiDung n WHERE {ActiveMember}
                  AND (@Q=N'' OR n.NguoiDungId=@Id OR CHARINDEX(@Q,
                       REPLACE(CONCAT_WS(N' ',n.HoTen,n.Email) COLLATE Latin1_General_100_CI_AI_SC,N'đ',N'd'))>0)
            )
            SELECT *, COUNT(*) OVER() AS Tong FROM Members
            ORDER BY CASE WHEN TrangThai='HOP_LE' THEN 0 ELSE 1 END,HoTen,NguoiDungId
            OFFSET @Skip ROWS FETCH NEXT @Size ROWS ONLY;
            """, ct, ("AdminId", user.Id), ("Q", term), ("Id", int.TryParse(term.TrimStart('#'), out var id) ? id : 0),
            ("Skip", (trang - 1) * size), ("Size", size));
        return Ok(new { muc = rows, tong = rows.FirstOrDefault()?["Tong"] ?? 0, trang, kichThuoc = size });
    }

    [HttpPost("/api/quan-tri/don-doi-tac"), Authorize(Roles = Roles.Admin)]
    public async Task<IActionResult> ApplyForMember(AdminPartnerApplication input,
        [FromServices] DauChanDiSanDbContext db, [FromServices] ILogger<PartnerApplicationsController> logger, CancellationToken ct)
    {
        if (!user.Admin || user.Id == input.NguoiDungId) throw ApiFault.Denied();
        if (!input.DaCoSuDongY) throw ApiFault.Invalid("Cần xác nhận thành viên đã đồng ý cho lập hồ sơ.");
        var form = input.HoSo;
        if (form.MoTa.Trim().Length < 20) throw ApiFault.Invalid("Giới thiệu cần ít nhất 20 ký tự sau khi bỏ khoảng trắng hai đầu.");
        if (form.DienThoai.Count(char.IsAsciiDigit) < 6) throw ApiFault.Invalid("Điện thoại cần ít nhất 6 chữ số.");
        if (form.Email.Any(char.IsWhiteSpace)) throw ApiFault.Invalid("Email liên hệ không được chứa khoảng trắng.");

        // Keep the member and role checks valid through the procedure's pending-only insert.
        await using var tx = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, ct);
        var member = (await sql.QueryAsync($"""
            SELECT {MemberStatus} FROM dbo.NguoiDung n WITH (UPDLOCK)
            WHERE n.NguoiDungId=@Id AND {ActiveMember};
            """, ct, ("AdminId", user.Id), ("Id", input.NguoiDungId))).SingleOrDefault();
        if (member?["TrangThai"] is not "HOP_LE")
            throw new ApiFault(409, "Thành viên không còn đủ điều kiện. Hãy chọn lại tài khoản hoạt động, đã xác minh email, chưa là đối tác và chưa có đơn chờ duyệt.");
        if (await db.DoiTacs.AnyAsync(x => x.TinhThanhId == form.TinhThanhId && x.Ten == form.Ten.Trim(), ct))
            throw new ApiFault(409, "Đã có đơn vị cùng tên tại tỉnh, thành này.");
        var created = await Submit(input.NguoiDungId, form, ct);
        await tx.CommitAsync(ct);
        logger.LogInformation("Admin {AdminId} confirmed member consent and created pending partner application {DonId} for {NguoiDungId}.",
            user.Id, created["DonId"], input.NguoiDungId);
        return StatusCode(201, created);
    }

    [HttpGet("/api/quan-tri/don-doi-tac"), Authorize(Roles = Roles.Admin)]
    public async Task<IActionResult> Queue([FromQuery, Range(1, 5000)] int trang = 1, CancellationToken ct = default,
        [StringLength(200)] string? q = null, string? trangThai = null, bool pageInfo = false)
    {
        if (trangThai is not (null or "" or "CHO_DUYET" or "DA_DUYET" or "TU_CHOI"))
            throw ApiFault.Invalid("Trạng thái hồ sơ không hợp lệ.");
        const string filter = """
             FROM dbo.DonDangKyDoiTac d JOIN dbo.NguoiDung n ON n.NguoiDungId=d.NguoiDungId
             JOIN dbo.TinhThanh t ON t.TinhThanhId=d.TinhThanhId
             WHERE (@Status='' OR d.TrangThai=@Status) AND (@Q=N'' OR
                CHARINDEX(@Q, REPLACE(CONCAT_WS(N' ',d.Ten,n.HoTen,t.Ten,d.Email,d.DienThoai) COLLATE Latin1_General_100_CI_AI_SC,N'đ',N'd'))>0)
             """;
        (string Name, object? Value)[] args = [("Status", trangThai ?? ""),
            ("Q", q?.Trim().Replace('Đ','D').Replace('đ','d') ?? ""), ("Skip", (trang - 1) * 30)];
        var rows = await sql.QueryAsync("SELECT d.*, n.HoTen AS NguoiGui, t.Ten AS TinhThanh " + filter + """

            ORDER BY CASE WHEN d.TrangThai='CHO_DUYET' THEN 0 ELSE 1 END, d.DonId DESC
            OFFSET @Skip ROWS FETCH NEXT 30 ROWS ONLY;
            """, ct, args);
        if (!pageInfo) return Ok(rows);
        var count = (await sql.QueryAsync("SELECT COUNT(*) AS Tong " + filter, ct, args)).Single();
        return Ok(new { muc = rows, tong = count["Tong"], trang, kichThuoc = 30 });
    }

    [HttpPut("/api/quan-tri/don-doi-tac/{id:int}"), Authorize(Roles = Roles.Admin)]
    public async Task<IActionResult> Decide(int id, PartnerDecision input, CancellationToken ct)
    {
        if (!input.Duyet && string.IsNullOrWhiteSpace(input.LyDo)) throw ApiFault.Invalid("Nhập lý do từ chối.");
        await sql.RunAsync("dbo.usp_DuyetDonDoiTac", ct, ("DonId", id), ("NguoiDuyetId", user.Id),
            ("Duyet", input.Duyet), ("LyDo", input.Duyet ? null : input.LyDo?.Trim()));
        return NoContent();
    }
}
