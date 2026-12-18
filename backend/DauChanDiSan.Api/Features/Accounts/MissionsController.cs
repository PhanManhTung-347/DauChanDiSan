using DauChanDiSan.Api.Features.Accounts.DTOs;
using DauChanDiSan.Api.Validation;
using System.ComponentModel.DataAnnotations;
using DauChanDiSan.Api.Data;
using DauChanDiSan.Api.Data.Entities;
using DauChanDiSan.Api.Shared;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace DauChanDiSan.Api.Features.Accounts;

[ApiController, Route("api/nhiem-vu"), Authorize(Policy = Roles.Account)]
public sealed class MissionsController(DauChanDiSanDbContext db, SqlProcedures sql, CurrentUser user) : ControllerBase
{
    [HttpGet, AllowAnonymous, ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
    public async Task<IActionResult> List(CancellationToken ct) => Ok(await sql.QueryAsync("""
        SELECT n.NhiemVuId,n.HuyHieuId,n.DiSanId,n.LoaiDiSanId,n.Loai,n.Ten,n.MoTa,n.SoDiSanCanDat,
               n.BatDauUtc,n.KetThucUtc,n.CongKhai,d.Slug AS SlugBaiDoc,h.Ten AS TenHuyHieu,
               l.Ten AS TenLoaiDiSan,q.SoCauHoi,
               CASE WHEN b.NhiemVuId IS NULL OR n.HuyHieuId IS NOT NULL
                    THEN COALESCE(p.MucTieu,n.SoDiSanCanDat,q.SoCauHoi) END AS MucTieu,
               CASE WHEN @User IS NULL OR (b.NhiemVuId IS NOT NULL AND n.HuyHieuId IS NULL) THEN NULL
                    WHEN n.Loai='DEM_DI_SAN' AND p.HoanThanhLucUtc IS NULL THEN c.SoDiemDen
                    ELSE COALESCE(p.SoDaDat,0) END AS SoDaDat,
               p.HoanThanhLucUtc,CAST(IIF(s.Diem IS NULL,0,1) AS bit) AS DaNhanDiem
        FROM dbo.NhiemVu n
        LEFT JOIN dbo.BaiKiemTraDiSan b ON b.NhiemVuId=n.NhiemVuId
        LEFT JOIN dbo.vw_DiSanCongKhai d ON d.DiSanId=b.DiSanId AND d.DiSanId=n.DiSanId
        LEFT JOIN dbo.HuyHieu h ON h.HuyHieuId=n.HuyHieuId
        LEFT JOIN dbo.LoaiDiSan l ON l.LoaiDiSanId=n.LoaiDiSanId
        LEFT JOIN dbo.TienDoNhiemVu p ON p.NhiemVuId=n.NhiemVuId AND p.NguoiDungId=@User
        LEFT JOIN dbo.DiemDiSan s ON s.DiSanId=b.DiSanId AND s.NguoiDungId=@User
        OUTER APPLY (SELECT COUNT(*) AS SoCauHoi FROM dbo.CauHoiNhiemVu WHERE NhiemVuId=n.NhiemVuId) q
        -- Match usp_CapNhatTienDoNhiemVu without issuing rewards on GET (including newly opened missions).
        OUTER APPLY (SELECT COUNT(DISTINCT k.DiSanId) AS SoDiemDen FROM dbo.CheckInDiSan k
            JOIN dbo.DiSan ds ON ds.DiSanId=k.DiSanId
            WHERE n.Loai='DEM_DI_SAN' AND k.NguoiDungId=@User AND k.ThoiGianUtc>=n.BatDauUtc
              AND (n.KetThucUtc IS NULL OR k.ThoiGianUtc<n.KetThucUtc)
              AND (n.LoaiDiSanId IS NULL OR ds.LoaiDiSanId=n.LoaiDiSanId)) c
        WHERE n.CongKhai=1 AND n.BatDauUtc<=SYSUTCDATETIME() AND (n.KetThucUtc IS NULL OR n.KetThucUtc>SYSUTCDATETIME())
          AND (b.NhiemVuId IS NULL OR (d.Slug IS NOT NULL AND n.Loai='QUIZ'))
        ORDER BY n.NhiemVuId;
        """, ct, ("User", user.OptionalId)));

    // A reading quiz is submitted as one attempt (points and optional badge). Do not let the
    // individual-question route bypass that boundary, even if someone knows its question IDs.
    private async Task RequireStandalone(int missionId, CancellationToken ct)
    {
        if ((await sql.QueryAsync("SELECT 1 FROM dbo.BaiKiemTraDiSan WHERE NhiemVuId=@Id;", ct, ("Id", missionId))).Count > 0)
            throw ApiFault.Missing("Hãy mở bài kiểm tra từ trang di sản công khai.");
    }

    [HttpGet("{id:int}/cau-hoi"), AllowAnonymous]
    public async Task<IActionResult> Questions(int id, CancellationToken ct)
    {
        await RequireStandalone(id, ct);
        var now = DateTime.UtcNow;
        if (!await db.NhiemVus.AnyAsync(x => x.NhiemVuId == id && x.CongKhai && x.Loai == "QUIZ"
                && x.BatDauUtc <= now && (x.KetThucUtc == null || x.KetThucUtc > now), ct))
            throw ApiFault.Missing("Quiz chưa mở.");
        return Ok(await db.CauHoiNhiemVus.AsNoTracking().Where(x => x.NhiemVuId == id).OrderBy(x => x.ThuTu)
            .Select(x => new { x.CauHoiId, x.ThuTu, x.NoiDung,
                luaChon = x.LuaChonCauHois.OrderBy(y => y.ThuTu).Select(y => new { y.LuaChonId, y.ThuTu, y.NoiDung }) })
            .ToListAsync(ct));
    }

    [HttpPost("cau-hoi/{id:int}/tra-loi")]
    public async Task<IActionResult> Submit(int id, QuizSubmission input, CancellationToken ct)
    {
        var question = await db.CauHoiNhiemVus.Where(q => q.CauHoiId == id)
            .Select(q => new { q.NhiemVuId, q.GiaiThich }).SingleOrDefaultAsync(ct) ?? throw ApiFault.Missing("Không tìm thấy câu hỏi.");
        await RequireStandalone(question.NhiemVuId, ct);
        var result = (await sql.RunAsync("dbo.usp_NopCauTraLoi", ct, ("NguoiDungId", user.Id),
            ("CauHoiId", id), ("LuaChonId", input.LuaChonId))).Single();
        result["GiaiThich"] = question.GiaiThich;
        return Ok(result);
    }

    [HttpPost("{id:int}/tien-do")]
    public async Task<IActionResult> Progress(int id, CancellationToken ct)
    {
        await RequireStandalone(id, ct);
        return Ok((await sql.RunAsync("dbo.usp_CapNhatTienDoNhiemVu", ct, ("NguoiDungId", user.Id),
            ("NhiemVuId", id))).Single());
    }

    [HttpGet("huy-hieu/toi")]
    public async Task<IActionResult> Badges(CancellationToken ct) =>
        Ok(await (from earned in db.HuyHieuNguoiDungs.AsNoTracking()
                  join badge in db.HuyHieus on earned.HuyHieuId equals badge.HuyHieuId
                  where earned.NguoiDungId == user.Id
                  orderby earned.NhanLucUtc descending
                  select new { badge.HuyHieuId, badge.Ma, badge.Ten, badge.MoTa, badge.AnhPath, earned.NhanLucUtc })
            .ToListAsync(ct));
}

[ApiController, Route("api/quan-tri/nhiem-vu"), Authorize(Roles = Roles.Admin)]
public sealed class MissionAdminController(DauChanDiSanDbContext db, CurrentUser user) : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> List(CancellationToken ct)
    {
        var rows = await db.NhiemVus.AsNoTracking().OrderByDescending(x => x.NhiemVuId)
            .Select(x => new { Row = x, HasProgress = x.TienDoNhiemVus.Any() || x.CauHoiNhiemVus.Any(q => q.LuaChonCauHois.Any(a => a.KetQuaTraLois.Any())) })
            .ToListAsync(ct);
        return Ok(rows.Select(item =>
        {
            var x = item.Row;
            return new { x.NhiemVuId, x.Ten, x.MoTa, x.Loai, x.DiSanId, x.LoaiDiSanId, x.SoDiSanCanDat, x.HuyHieuId,
                x.BatDauUtc, x.KetThucUtc, x.CongKhai, daCoTienDo = item.HasProgress, phienBan = Version(x) };
        }));
    }

    // This table predates SQL rowversion. Compare a snapshot of all editable scalar fields under the write lock.
    internal static string Version(NhiemVu row) => Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(
        System.Text.Json.JsonSerializer.SerializeToUtf8Bytes(new { row.NhiemVuId, row.Ten, row.MoTa, row.Loai, row.DiSanId,
            row.LoaiDiSanId, row.SoDiSanCanDat, row.HuyHieuId, row.BatDauUtc, row.KetThucUtc, row.CongKhai })));

    public sealed record TextInput([Required, StringLength(160)] string Ten, [Required, StringLength(800)] string MoTa,
        [Required, StringLength(64)] string PhienBan);

    [HttpPut("{id:int}/mo-ta")]
    public async Task<IActionResult> UpdateText(int id, TextInput input, CancellationToken ct)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        var row = await LockMissionAsync(id, ct);
        if (Version(row) != input.PhienBan) throw new ApiFault(409, "Nhiệm vụ đã thay đổi. Hãy tải lại trước khi sửa.");
        row.Ten = input.Ten.Trim();
        row.MoTa = input.MoTa.Trim();
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        return NoContent();
    }

    [HttpPost]
    public async Task<IActionResult> Create(MissionInput input, CancellationToken ct)
    {
        var row = new NhiemVu();
        ApplyMission(row, input);
        db.NhiemVus.Add(row);
        await db.SaveChangesAsync(ct);
        return StatusCode(201, new { row.NhiemVuId });
    }

    [HttpPut("{id:int}")]
    public async Task<IActionResult> Update(int id, MissionInput input, CancellationToken ct)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        var row = await LockMissionAsync(id, ct);
        if (input.PhienBan != null && Version(row) != input.PhienBan)
            throw new ApiFault(409, "Nhiệm vụ đã thay đổi. Hãy tải lại trước khi sửa.");
        if (row.CongKhai || await db.TienDoNhiemVus.AnyAsync(x => x.NhiemVuId == id, ct)
            || await db.KetQuaTraLois.AnyAsync(x => x.LuaChonCauHoi.CauHoi.NhiemVuId == id, ct))
            throw new ApiFault(409, "Chỉ sửa nhiệm vụ đang ẩn và chưa có tiến độ.");
        if (input.Loai != row.Loai && await db.CauHoiNhiemVus.AnyAsync(x => x.NhiemVuId == id, ct))
            throw new ApiFault(409, "Hãy xóa câu hỏi nháp trước khi đổi loại nhiệm vụ.");
        ApplyMission(row, input);
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        return NoContent();
    }

    [HttpGet("huy-hieu")]
    public async Task<IActionResult> ListBadges(CancellationToken ct) =>
        Ok(await db.HuyHieus.AsNoTracking().OrderBy(x => x.Ten).ToListAsync(ct));

    [HttpPost("huy-hieu")]
    public async Task<IActionResult> CreateBadge(BadgeInput input, CancellationToken ct)
    {
        MediaValidation.RequireOwner(user.Id, input.AnhPath);
        var code = string.IsNullOrWhiteSpace(input.Ma) ? AdministrativeCode.Create(input.Ten) : input.Ma.Trim();
        var row = new HuyHieu { Ma = code, Ten = input.Ten.Trim(), MoTa = input.MoTa, AnhPath = input.AnhPath };
        db.HuyHieus.Add(row);
        await db.SaveChangesAsync(ct);
        return StatusCode(201, new { row.HuyHieuId });
    }

    [HttpGet("{id:int}/cau-hoi")]
    public async Task<IActionResult> ListQuestions(int id, CancellationToken ct) =>
        Ok(await db.CauHoiNhiemVus.AsNoTracking().Where(x => x.NhiemVuId == id)
            .OrderBy(x => x.ThuTu).Select(x => new { x.CauHoiId, x.ThuTu, x.NoiDung, x.GiaiThich,
                luaChon = x.LuaChonCauHois.OrderBy(y => y.ThuTu).Select(y => new { y.LuaChonId, y.ThuTu, y.NoiDung, y.Dung }) })
            .ToListAsync(ct));

    [HttpPost("{id:int}/cau-hoi")]
    [HttpPut("{id:int}/cau-hoi/{questionId:int}")]
    public async Task<IActionResult> SaveQuestion(int id, int? questionId, QuestionInput input, CancellationToken ct)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        await RequireEditableQuizAsync(id, ct);
        var question = questionId is int key
            ? await db.CauHoiNhiemVus.SingleOrDefaultAsync(x => x.NhiemVuId == id && x.CauHoiId == key, ct)
                ?? throw ApiFault.Missing("Không tìm thấy câu hỏi.")
            : new CauHoiNhiemVu { NhiemVuId = id };
        (question.ThuTu, question.NoiDung, question.GiaiThich) =
            (input.ThuTu, input.NoiDung.Trim(), input.GiaiThich);
        if (questionId is null) db.CauHoiNhiemVus.Add(question);
        else await db.LuaChonCauHois.Where(x => x.CauHoiId == questionId).ExecuteDeleteAsync(ct);

        for (var i = 0; i < input.LuaChon.Count; i++)
        {
            var option = input.LuaChon[i];
            question.LuaChonCauHois.Add(new LuaChonCauHoi
            {
                ThuTu = (byte)(i + 1), NoiDung = option.NoiDung.Trim(), Dung = option.Dung
            });
        }
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        return StatusCode(questionId is null ? 201 : 200, new { question.CauHoiId });
    }

    [HttpDelete("{id:int}/cau-hoi/{questionId:int}")]
    public async Task<IActionResult> DeleteQuestion(int id, int questionId, CancellationToken ct)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        await RequireEditableQuizAsync(id, ct);
        var question = await db.CauHoiNhiemVus.SingleOrDefaultAsync(x => x.NhiemVuId == id && x.CauHoiId == questionId, ct)
            ?? throw ApiFault.Missing("Không tìm thấy câu hỏi.");
        await db.LuaChonCauHois.Where(x => x.CauHoiId == questionId).ExecuteDeleteAsync(ct);
        db.CauHoiNhiemVus.Remove(question);
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        return NoContent();
    }

    [HttpPut("{id:int}/cong-khai")]
    public async Task<IActionResult> Publish(int id, PublishInput input, CancellationToken ct)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        var mission = await LockMissionAsync(id, ct);
        if (input.CongKhai && mission.Loai == "QUIZ" && !await db.CauHoiNhiemVus.AnyAsync(x => x.NhiemVuId == id, ct))
            throw ApiFault.Invalid("Quiz cần ít nhất một câu hỏi.");
        mission.CongKhai = input.CongKhai;
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        return NoContent();
    }

    private async Task<NhiemVu> LockMissionAsync(int id, CancellationToken ct) =>
        await db.NhiemVus.FromSqlInterpolated($"SELECT * FROM dbo.NhiemVu WITH (UPDLOCK,HOLDLOCK) WHERE NhiemVuId={id}")
            .SingleOrDefaultAsync(ct) ?? throw ApiFault.Missing("Nhiệm vụ không tồn tại.");

    private async Task RequireEditableQuizAsync(int id, CancellationToken ct)
    {
        var mission = await LockMissionAsync(id, ct);
        if (mission.CongKhai || mission.Loai != "QUIZ")
            throw ApiFault.Invalid("Chỉ chỉnh sửa câu hỏi của quiz đang ẩn.");
        if (await db.KetQuaTraLois.AnyAsync(x => x.LuaChonCauHoi.CauHoi.NhiemVuId == id, ct))
            throw new ApiFault(409, "Quiz đã có lượt trả lời. Hãy tạo nhiệm vụ mới.");
    }

    private static void ApplyMission(NhiemVu row, MissionInput input)
    {
        (row.Loai, row.Ten, row.MoTa, row.HuyHieuId, row.DiSanId, row.LoaiDiSanId, row.SoDiSanCanDat) =
            (input.Loai, input.Ten.Trim(), input.MoTa.Trim(), input.HuyHieuId, input.DiSanId, input.LoaiDiSanId, input.SoDiSanCanDat);
        row.BatDauUtc = input.BatDauUtc.UtcDateTime;
        row.KetThucUtc = input.KetThucUtc?.UtcDateTime;
    }
}
