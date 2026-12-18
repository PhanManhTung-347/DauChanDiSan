using System.ComponentModel.DataAnnotations;
using DauChanDiSan.Api.Data;
using DauChanDiSan.Api.Shared;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace DauChanDiSan.Api.Features.Discovery;

public sealed record QuizAnswer(int CauHoiId, int LuaChonId);
public sealed record QuizAttempt([Required, MinLength(1), MaxLength(100)] QuizAnswer[] TraLoi);

[ApiController, Route("api/di-san/{id:int}/bai-kiem-tra")]
public sealed class HeritageLearningController(DauChanDiSanDbContext db, SqlProcedures sql, CurrentUser user) : ControllerBase
{
    private const int Points = 10;
    private sealed record ReadingQuiz(int Id, string? Badge, bool HasPoints, bool HasBadge, int Progress);

    [HttpGet, ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
    public async Task<IActionResult> Read(int id, CancellationToken ct)
    {
        var quiz = await FindQuiz(id, ct);
        var missionId = quiz?.Id;
        var questions = await db.CauHoiNhiemVus.AsNoTracking().Where(x => x.NhiemVuId == missionId)
            .OrderBy(x => x.ThuTu).Select(x => new { x.CauHoiId, x.NoiDung,
                luaChon = x.LuaChonCauHois.OrderBy(a => a.ThuTu).Select(a => new { a.LuaChonId, a.NoiDung }) }).ToListAsync(ct);
        return Ok(new { cauHoi = questions, diemThuong = Points, daNhanDiem = quiz?.HasPoints == true,
            tenHuyHieu = quiz?.Badge, daNhanHuyHieu = quiz?.HasBadge == true, soDaDat = quiz?.Progress ?? 0 });
    }

    [HttpPost, Authorize(Policy = Roles.Account)]
    public async Task<IActionResult> Submit(int id, QuizAttempt input, CancellationToken ct)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        // Same lock order as the existing answer/check-in procedures. Serialize one member's rewards,
        // not all visitors to this heritage. Everything below participates in this transaction.
        if ((await sql.QueryAsync("SELECT 1 FROM dbo.NguoiDung WITH (UPDLOCK,HOLDLOCK) WHERE NguoiDungId=@User AND HoatDong=1;",
                ct, ("User", user.Id))).Count == 0) throw ApiFault.Denied();
        var quiz = await FindQuiz(id, ct) ?? throw ApiFault.Missing("Di sản chưa mở bài kiểm tra.");
        var questions = await db.CauHoiNhiemVus.AsNoTracking().Include(x => x.LuaChonCauHois)
            .Where(x => x.NhiemVuId == quiz.Id).OrderBy(x => x.ThuTu).ToListAsync(ct);
        if (questions.Count == 0 || input.TraLoi.Length != questions.Count || input.TraLoi.Any(x => x is null)
            || input.TraLoi.Select(x => x.CauHoiId).Distinct().Count() != questions.Count)
            throw ApiFault.Invalid("Hãy chọn một đáp án cho mỗi câu hỏi.");
        var selected = input.TraLoi.ToDictionary(x => x.CauHoiId, x => x.LuaChonId);
        var detail = questions.Select(q =>
        {
            var answer = selected.TryGetValue(q.CauHoiId, out var key) ? q.LuaChonCauHois.SingleOrDefault(x => x.LuaChonId == key) : null;
            if (answer is null) throw ApiFault.Invalid("Đáp án không hợp lệ.");
            return new { q.CauHoiId, answer.LuaChonId, answer.Dung, q.GiaiThich };
        }).ToArray();
        var correct = detail.Count(x => x.Dung);
        var pass = correct * 3 >= questions.Count * 2;
        var progress = quiz.Progress;
        var hasBadge = quiz.HasBadge;
        if (quiz.Badge is not null)
        {
            // The badge is for ALL distinct questions ever answered correctly within the mission window,
            // not for the two-thirds points threshold on this attempt. The procedure owns that rule.
            foreach (var answer in detail)
            {
                var row = (await sql.RunAsync("dbo.usp_NopCauTraLoi", ct, ("NguoiDungId", user.Id),
                    ("CauHoiId", answer.CauHoiId), ("LuaChonId", answer.LuaChonId))).Single();
                progress = (int)row["SoDaDat"]!;
                hasBadge |= row["HoanThanhLucUtc"] is not null;
            }
        }
        var points = 0;
        if (pass)
        {
            var result = await sql.QueryAsync("""
                INSERT dbo.DiemDiSan(NguoiDungId,DiSanId,Diem)
                SELECT @User,@Id,@Points WHERE NOT EXISTS(
                    SELECT 1 FROM dbo.DiemDiSan WITH (UPDLOCK,HOLDLOCK) WHERE NguoiDungId=@User AND DiSanId=@Id);
                SELECT CASE WHEN @@ROWCOUNT=1 AND EXISTS (SELECT 1 FROM dbo.vw_MinhChung
                    WHERE NguoiDungId=@User AND Loai='KIEN_THUC' AND DiSanId=@Id AND ThuHoiLucUtc IS NULL)
                    THEN 1 ELSE 0 END AS Added;
                """, ct, ("User", user.Id), ("Id", id), ("Points", Points));
            if (result.Single()["Added"] is 1) points = Points;
        }
        await transaction.CommitAsync(ct);
        return Ok(new { soDung = correct, tong = questions.Count, dat = pass, diemCong = points, chiTiet = detail,
            tenHuyHieu = quiz.Badge, soDaDat = progress, daNhanHuyHieu = hasBadge, huyHieuMoi = !quiz.HasBadge && hasBadge });
    }

    private async Task<ReadingQuiz?> FindQuiz(int id, CancellationToken ct)
    {
        var rows = await sql.QueryAsync("""
            SELECT n.NhiemVuId,h.Ten,CAST(IIF(s.Diem IS NULL,0,1) AS bit) AS HasPoints,
                   CAST(IIF(e.HuyHieuId IS NULL,0,1) AS bit) AS HasBadge,COALESCE(p.SoDaDat,0) AS ProgressCount
            FROM dbo.BaiKiemTraDiSan b WITH (HOLDLOCK)
            JOIN dbo.NhiemVu n WITH (HOLDLOCK) ON n.NhiemVuId=b.NhiemVuId AND n.DiSanId=b.DiSanId
            JOIN dbo.vw_DiSanCongKhai d WITH (HOLDLOCK) ON d.DiSanId=b.DiSanId
            LEFT JOIN dbo.HuyHieu h ON h.HuyHieuId=n.HuyHieuId
            LEFT JOIN dbo.HuyHieuNguoiDung e ON e.HuyHieuId=h.HuyHieuId AND e.NguoiDungId=@User
            LEFT JOIN dbo.TienDoNhiemVu p ON p.NhiemVuId=n.NhiemVuId AND p.NguoiDungId=@User
            LEFT JOIN dbo.DiemDiSan s ON s.DiSanId=b.DiSanId AND s.NguoiDungId=@User
            WHERE b.DiSanId=@Id AND n.Loai='QUIZ' AND n.CongKhai=1 AND n.BatDauUtc<=SYSUTCDATETIME()
              AND (n.KetThucUtc IS NULL OR n.KetThucUtc>SYSUTCDATETIME());
            """, ct, ("Id", id), ("User", user.OptionalId));
        return rows.SingleOrDefault() is { } row ? new((int)row["NhiemVuId"]!, row["Ten"] as string,
            (bool)row["HasPoints"]!, (bool)row["HasBadge"]!, (int)row["ProgressCount"]!) : null;
    }
}
