using DauChanDiSan.Api.Validation;
using System.ComponentModel.DataAnnotations;
using DauChanDiSan.Api.Data;
using DauChanDiSan.Api.Data.Entities;
using DauChanDiSan.Api.Shared;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace DauChanDiSan.Api.Features.CheckIns;

public sealed record JournalInput([Required, StringLength(160)] string TieuDe,
    [Required, StringLength(16000)] string NoiDung, DateOnly NgayGhi, long? CheckInId,
    [StringLength(450)] string? AnhBiaPath, [StringLength(450)] string? VideoPath,
    long? DiemHanhTrinhId = null, List<string>? AnhMoiPaths = null);
public sealed record JournalEditInput([Required, StringLength(160)] string TieuDe,
    [Required, StringLength(16000)] string NoiDung, DateOnly NgayGhi,
    [StringLength(450)] string? AnhBiaPath, [StringLength(450)] string? VideoPath,
    List<string>? AnhMoiPaths = null);
public sealed record JournalVisibility(bool CongKhai);

[ApiController, Route("api/so-tay"), Authorize(Policy = Roles.Account)]
public sealed class JournalController(DauChanDiSanDbContext db, SqlProcedures sql, CurrentUser user) : ControllerBase
{
    [HttpGet("hanh-trinh/{tripId:long}")]
    public async Task<IActionResult> List(long tripId, CancellationToken ct)
    {
        if (!await db.HanhTrinhs.AnyAsync(x => x.HanhTrinhId == tripId && x.NguoiDungId == user.Id, ct))
            throw ApiFault.Missing("Không tìm thấy hành trình.");
        return Ok(await db.NhatKyHanhTrinhs.AsNoTracking().Where(x => x.HanhTrinhId == tripId)
            .OrderByDescending(x => x.NgayGhi).ThenByDescending(x => x.NhatKyId)
            .Select(x => new
            {
                x.NhatKyId, x.HanhTrinhId, x.DiemHanhTrinhId, x.CheckInId, x.TieuDe, x.NgayGhi,
                x.AnhBiaPath, x.VideoPath, x.CongKhai, x.TaoLucUtc,
                MaChiaSe = x.CongKhai ? (Guid?)x.MaChiaSe : null,
                AnhPaths = x.MediaNhatKies
                    .Where(m => m.AnhPath != null && m.AnhPath != "" && !m.AnhPath.StartsWith("demo/"))
                    .OrderBy(m => m.ThuTu).Select(m => m.AnhPath!).ToList()
            }).ToListAsync(ct));
    }

    [HttpGet("{id:long}")]
    public async Task<IActionResult> Detail(long id, CancellationToken ct)
    {
        var journal = await Owned(id, ct);
        var media = await db.MediaNhatKies.AsNoTracking().Where(x => x.NhatKyId == id)
            .OrderBy(x => x.ThuTu).ToListAsync(ct);
        return Ok(new { journal, media });
    }

    [HttpPost("hanh-trinh/{tripId:long}")]
    public async Task<IActionResult> Create(long tripId, JournalInput input, CancellationToken ct)
    {
        if (input.NgayGhi == default) throw ApiFault.Invalid("Cần ngày ghi nhật ký.");
        if (input.CheckInId is <= 0) throw ApiFault.Invalid("Check-in không hợp lệ.");
        if (input.DiemHanhTrinhId is <= 0) throw ApiFault.Invalid("Điểm dừng không hợp lệ.");
        if (!await db.HanhTrinhs.AsNoTracking().AnyAsync(x => x.HanhTrinhId == tripId && x.NguoiDungId == user.Id, ct))
            throw ApiFault.Missing("Không tìm thấy hành trình.");
        if (input.DiemHanhTrinhId is long stopId)
        {
            var stop = await db.DiemHanhTrinhs.AsNoTracking()
                .Where(x => x.DiemHanhTrinhId == stopId && x.HanhTrinhId == tripId && x.HanhTrinh.NguoiDungId == user.Id)
                .Select(x => new { x.DiemHanhTrinhId, x.DiSanId })
                .SingleOrDefaultAsync(ct)
                ?? throw ApiFault.Invalid("Điểm dừng không thuộc hành trình này.");
            if (input.CheckInId is long checkInId && stop.DiSanId is int diSanId)
            {
                var checkInMatches = await db.CheckInDiSans.AsNoTracking()
                    .AnyAsync(x => x.CheckInId == checkInId && x.NguoiDungId == user.Id && x.DiSanId == diSanId, ct);
                if (!checkInMatches)
                    throw ApiFault.Invalid("Check-in không khớp với điểm dừng này.");
            }
        }
        MediaValidation.RequireOwner(user.Id, input.AnhBiaPath, input.VideoPath);
        MediaValidation.RequireKind(input.AnhBiaPath, input.VideoPath);
        var photos = NewPhotos(input.AnhMoiPaths, input.AnhBiaPath);
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var result = (await sql.RunAsync("dbo.usp_TaoNhatKy", ct, ("NguoiDungId", user.Id),
            ("HanhTrinhId", tripId), ("TieuDe", input.TieuDe.Trim()), ("NoiDung", input.NoiDung.Trim()),
            ("NgayGhi", input.NgayGhi), ("CheckInId", input.CheckInId), ("AnhBiaPath", input.AnhBiaPath),
            ("VideoPath", input.VideoPath), ("DiemHanhTrinhId", input.DiemHanhTrinhId))).Single();
        var id = (long)result["NhatKyId"]!;
        if (photos.Count > 0)
        {
            AppendPhotos(id, photos, 0);
            await db.SaveChangesAsync(ct);
        }
        await tx.CommitAsync(ct);
        return CreatedAtAction(nameof(Detail), new { id }, result);
    }

    [HttpPut("{id:long}")]
    public async Task<IActionResult> Edit(long id, JournalEditInput input, CancellationToken ct)
    {
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var row = await Owned(id, ct);
        if (input.NgayGhi == default) throw ApiFault.Invalid("Cần ngày ghi nhật ký.");
        // Appending photos should not clear omitted media. Legacy edits can still explicitly clear it.
        var appending = input.AnhMoiPaths is not null;
        var cover = input.AnhBiaPath ?? (appending ? row.AnhBiaPath : null);
        var video = input.VideoPath ?? (appending ? row.VideoPath : null);
        var changedCover = cover != row.AnhBiaPath ? cover : null;
        var changedVideo = video != row.VideoPath ? video : null;
        MediaValidation.RequireOwner(user.Id, changedCover, changedVideo);
        MediaValidation.RequireKind(changedCover, changedVideo);
        var photos = NewPhotos(input.AnhMoiPaths, cover);
        if (photos.Count > 0)
        {
            // Lock the journal's media range until save, including gaps and video-only rows.
            var existing = await db.MediaNhatKies.FromSqlInterpolated($"""
                    SELECT * FROM dbo.MediaNhatKy WITH (UPDLOCK, HOLDLOCK) WHERE NhatKyId = {id}
                    """)
                .Select(m => new { m.AnhPath, m.ThuTu }).ToListAsync(ct);
            var known = existing.Select(m => m.AnhPath).ToHashSet(StringComparer.OrdinalIgnoreCase);
            photos.RemoveAll(path => known.Contains(path));
            AppendPhotos(id, photos, existing.Max(m => (short?)m.ThuTu) ?? 0);
        }
        (row.TieuDe, row.NoiDung, row.NgayGhi, row.AnhBiaPath, row.VideoPath) =
            (input.TieuDe.Trim(), input.NoiDung.Trim(), input.NgayGhi, cover, video);
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return NoContent();
    }

    private List<string> NewPhotos(List<string>? paths, string? cover)
    {
        if (paths is null) return [];
        if (paths.Count > 10) throw ApiFault.Invalid("Chỉ được thêm tối đa 10 ảnh mỗi lần lưu.");
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        if (cover is not null) seen.Add(cover);
        var photos = new List<string>();
        foreach (var path in paths)
        {
            MediaValidation.RequireOne(path, null);
            MediaValidation.RequireOwner(user.Id, path);
            if (seen.Add(path)) photos.Add(path);
        }
        return photos;
    }

    private void AppendPhotos(long id, List<string> photos, short lastOrder)
    {
        if (lastOrder + photos.Count > short.MaxValue)
            throw ApiFault.Invalid("Nhật ký đã hết chỗ để thêm ảnh.");
        foreach (var path in photos)
            db.MediaNhatKies.Add(new MediaNhatKy { NhatKyId = id, AnhPath = path, ThuTu = ++lastOrder });
    }

    [HttpDelete("{id:long}")]
    public async Task<IActionResult> Delete(long id, CancellationToken ct)
    {
        var row = await Owned(id, ct);
        db.MediaNhatKies.RemoveRange(await db.MediaNhatKies.Where(x => x.NhatKyId == id).ToListAsync(ct));
        db.NhatKyHanhTrinhs.Remove(row);
        await db.SaveChangesAsync(ct);
        return NoContent();
    }

    [HttpPut("{id:long}/chia-se")]
    public async Task<IActionResult> Visibility(long id, JournalVisibility input, CancellationToken ct)
    {
        var row = await Owned(id, ct);
        row.CongKhai = input.CongKhai;
        await db.SaveChangesAsync(ct);
        return Ok(new { row.CongKhai, row.MaChiaSe });
    }

    [HttpPost("{id:long}/media")]
    public async Task<IActionResult> AddMedia(long id, MediaInput input, CancellationToken ct)
    {
        await Owned(id, ct);
        MediaValidation.RequireOne(input.AnhPath, input.VideoPath);
        MediaValidation.RequireOwner(user.Id, input.AnhPath, input.VideoPath);
        var media = new MediaNhatKy { NhatKyId = id, AnhPath = input.AnhPath, VideoPath = input.VideoPath,
            ChuThich = input.ChuThich, ThuTu = input.ThuTu };
        db.MediaNhatKies.Add(media);
        await db.SaveChangesAsync(ct);
        return StatusCode(201, new { media.MediaId });
    }

    [HttpDelete("{id:long}/media/{mediaId:long}")]
    public async Task<IActionResult> DeleteMedia(long id, long mediaId, CancellationToken ct)
    {
        await Owned(id, ct);
        var media = await db.MediaNhatKies.SingleOrDefaultAsync(x => x.NhatKyId == id && x.MediaId == mediaId, ct)
            ?? throw ApiFault.Missing("Media không tồn tại.");
        db.MediaNhatKies.Remove(media);
        await db.SaveChangesAsync(ct);
        return NoContent();
    }

    [HttpGet("chia-se/{code:guid}"), AllowAnonymous]
    public async Task<IActionResult> Shared(Guid code, CancellationToken ct)
    {
        var journal = await db.VwNhatKyCongKhais.SingleOrDefaultAsync(x => x.MaChiaSe == code, ct)
            ?? throw ApiFault.Missing("Nhật ký không khả dụng.");
        var media = await db.MediaNhatKies.AsNoTracking().Where(x => x.NhatKy.MaChiaSe == code)
            .OrderBy(x => x.ThuTu).Select(x => new { x.AnhPath, x.VideoPath, x.ChuThich, x.ThuTu }).ToListAsync(ct);
        return Ok(new { journal, media });
    }

    private async Task<NhatKyHanhTrinh> Owned(long id, CancellationToken ct) =>
        await db.NhatKyHanhTrinhs.SingleOrDefaultAsync(x => x.NhatKyId == id && x.HanhTrinh.NguoiDungId == user.Id, ct)
        ?? throw ApiFault.Missing("Nhật ký không tồn tại.");
}
