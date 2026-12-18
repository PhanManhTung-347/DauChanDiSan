using System.ComponentModel.DataAnnotations;
using System.Data;
using DauChanDiSan.Api.Data;
using DauChanDiSan.Api.Features.Accounts;
using DauChanDiSan.Api.Shared;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace DauChanDiSan.Api.Features.Discovery;

[ApiController, Route("api/quan-tri"), Authorize(Roles = Roles.Admin)]
public sealed class ContentRemovalController(DauChanDiSanDbContext db) : ControllerBase
{
    // Delete only independent records. Do not cascade to user history, schedules, sources, media or quiz answers.
    [HttpDelete("di-san/{id:int}")]
    public Task<IActionResult> Place(int id, [FromQuery, Required] string phienBan, CancellationToken ct) =>
        Remove(async () =>
        {
            var version = await db.DiSans.Where(x => x.DiSanId == id).Select(x => x.PhienBan).SingleOrDefaultAsync(ct);
            CheckVersion(version, phienBan);
            // A topic mapping belongs to this record, but the topics themselves are shared.
            await db.Database.ExecuteSqlInterpolatedAsync($"DELETE dbo.DiSanChuDe WHERE DiSanId={id}", ct);
            return await db.DiSans.Where(x => x.DiSanId == id).ExecuteDeleteAsync(ct);
        }, "Di sản còn liên kết với giờ tham quan, tư liệu, ảnh hoặc dữ liệu khác. Hãy ẩn di sản nếu muốn ngừng hiển thị.", ct);

    [HttpDelete("trai-nghiem/{id:int}")]
    public Task<IActionResult> Experience(int id, [FromQuery, Required] string phienBan, CancellationToken ct) =>
        Remove(async () =>
        {
            var version = await db.TraiNghiems.Where(x => x.TraiNghiemId == id).Select(x => x.PhienBan).SingleOrDefaultAsync(ct);
            CheckVersion(version, phienBan);
            return await db.TraiNghiems.Where(x => x.TraiNghiemId == id).ExecuteDeleteAsync(ct);
        }, "Trải nghiệm còn lịch, ảnh hoặc dữ liệu liên quan. Không thể xóa. Hãy dùng chức năng Ẩn để giữ lịch sử.", ct);

    [HttpDelete("nhiem-vu/{id:int}")]
    public Task<IActionResult> Mission(int id, [FromQuery, Required] string phienBan, CancellationToken ct) =>
        Remove(async () =>
        {
            var row = await db.NhiemVus.AsNoTracking().SingleOrDefaultAsync(x => x.NhiemVuId == id, ct)
                ?? throw ApiFault.Missing("Không tìm thấy nhiệm vụ.");
            if (MissionAdminController.Version(row) != phienBan) throw Changed();
            if (await db.CauHoiNhiemVus.AnyAsync(x => x.NhiemVuId == id, ct))
                throw new ApiFault(409, "Nhiệm vụ còn câu hỏi. Hãy ẩn nhiệm vụ hoặc xóa từng câu hỏi nháp trong phần Sửa trước.");
            return await db.NhiemVus.Where(x => x.NhiemVuId == id).ExecuteDeleteAsync(ct);
        }, "Nhiệm vụ đã có tiến độ hoặc còn liên kết với bài kiểm tra. Chỉ có thể ẩn để giữ kết quả của thành viên.", ct);

    private static ApiFault Changed() => new(409, "Nội dung đã thay đổi. Hãy tải lại và kiểm tra trước khi xóa.");
    private static void CheckVersion(byte[]? version, string supplied)
    {
        if (version == null) throw ApiFault.Missing("Nội dung không còn tồn tại.");
        if (Convert.ToBase64String(version) != supplied) throw Changed();
    }

    private async Task<IActionResult> Remove(Func<Task<int>> remove, string conflict, CancellationToken ct)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        try
        {
            if (await remove() != 1) throw Changed();
            await transaction.CommitAsync(ct);
            return NoContent();
        }
        catch (SqlException e) when (e.Number == 547)
        {
            throw new ApiFault(409, conflict);
        }
    }
}
