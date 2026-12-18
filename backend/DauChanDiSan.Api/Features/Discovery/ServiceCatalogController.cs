using System.ComponentModel.DataAnnotations;
using System.Text.RegularExpressions;
using DauChanDiSan.Api.Shared;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.SqlClient;

namespace DauChanDiSan.Api.Features.Discovery;

[ApiController, Route("api/quan-tri/dich-vu/{id:int}/danh-muc"), Authorize(Roles = Roles.Admin)]
public sealed class ServiceCatalogController(SqlProcedures sql, IWebHostEnvironment env) : ControllerBase
{
    // Only offer paths that the write endpoints accept, relative to the public service image folder.
    private const string AssetPattern = @"\A/images/dich-vu/(?:[A-Za-z0-9_-]+/)*[A-Za-z0-9_-]+\.(?i:jpe?g|png|webp|svg)\z";
    private static bool IsAssetPath(string path) => path.Length <= 400 && Regex.IsMatch(path, AssetPattern);

    private void ValidateAsset(string path)
    {
        if (!IsAssetPath(path) || !System.IO.File.Exists(Path.Combine(env.WebRootPath, path[1..])))
            throw ApiFault.Invalid("Chọn ảnh có trong bộ ảnh dịch vụ.");
    }

    [HttpGet]
    public async Task<IActionResult> Read(int id, CancellationToken ct)
    {
        var photos = await sql.QueryAsync("SELECT AnhId,AnhPath,ChuThich,ThuTu,HoatDong FROM dbo.DichVuHinhAnh WHERE DichVuId=@Id ORDER BY ThuTu,AnhId;", ct, ("Id", id));
        var items = await sql.QueryAsync("""
            SELECT MucId,MaMuc,LoaiMuc,Nhom,Ten,MoTa,GiaVnd,SucChua,AnhPath,ThuTu,HoatDong
            FROM dbo.DichVuBangGiaMuc WHERE DichVuId=@Id ORDER BY ThuTu,MucId;
            """, ct, ("Id", id));
        var dir = Path.Combine(env.WebRootPath, "images", "dich-vu");
        var assets = Directory.Exists(dir) ? Directory.EnumerateFiles(dir, "*", SearchOption.AllDirectories)
            .Select(f => "/images/dich-vu/" + Path.GetRelativePath(dir, f).Replace(Path.DirectorySeparatorChar, '/'))
            .Where(IsAssetPath).Order(StringComparer.Ordinal).ToArray() : [];
        return Ok(new { photos, items, assets });
    }

    [HttpPost("anh"), HttpPut("anh/{photo:int}")]
    public async Task<IActionResult> SavePhoto(int id, int? photo, PhotoInput f, CancellationToken ct)
    {
        ValidateAsset(f.AnhPath);
        try
        {
            var rows = await sql.QueryAsync("""
                IF @Photo IS NULL
                    INSERT dbo.DichVuHinhAnh(DichVuId,AnhPath,ChuThich,ThuTu,HoatDong)
                    OUTPUT inserted.AnhId VALUES(@Id,@Path,@Text,@Pos,@Active);
                ELSE BEGIN
                    -- Moving to an occupied position swaps the two positions in one statement.
                    -- Hidden photos reserve positions too, per UNIQUE (DichVuId, ThuTu).
                    DECLARE @changed TABLE (AnhId int);
                    UPDATE a SET ThuTu=CASE WHEN a.AnhId=@Photo THEN @Pos ELSE original.ThuTu END,
                        AnhPath=CASE WHEN a.AnhId=@Photo THEN @Path ELSE a.AnhPath END,
                        ChuThich=CASE WHEN a.AnhId=@Photo THEN @Text ELSE a.ChuThich END,
                        HoatDong=CASE WHEN a.AnhId=@Photo THEN @Active ELSE a.HoatDong END
                    OUTPUT inserted.AnhId INTO @changed
                    FROM dbo.DichVuHinhAnh a
                    JOIN dbo.DichVuHinhAnh original WITH (UPDLOCK,HOLDLOCK) ON original.DichVuId=a.DichVuId
                    WHERE a.DichVuId=@Id AND original.AnhId=@Photo AND (a.AnhId=@Photo OR a.ThuTu=@Pos);
                    SELECT AnhId FROM @changed WHERE AnhId=@Photo;
                END;
                """, ct, ("Id", id), ("Photo", photo), ("Path", f.AnhPath), ("Text", f.ChuThich), ("Pos", f.ThuTu), ("Active", f.HoatDong));
            return rows.Count == 0 ? NotFound() : Ok(rows[0]);
        }
        catch (SqlException ex) when (ex.Number is 2601 or 2627)
        {
            throw new ApiFault(409, "Vị trí ảnh đã được sử dụng. Chọn thứ tự còn trống khi thêm ảnh mới.");
        }
    }

    [HttpPost("muc"), HttpPut("muc/{item:int}")]
    public async Task<IActionResult> SaveItem(int id, int? item, PriceItemInput f, CancellationToken ct)
    {
        if (f.AnhPath is not null) ValidateAsset(f.AnhPath);
        var code = string.IsNullOrWhiteSpace(f.MaMuc) ? (item.HasValue ? null : AdministrativeCode.Create(f.Ten)) : f.MaMuc.Trim();
        if (f.GiaVnd is decimal price && decimal.Truncate(price) != price)
            throw ApiFault.Invalid("Giá phải là số nguyên đồng.");
        var rows = await sql.QueryAsync("""
            DECLARE @Type varchar(8) = (SELECT CASE WHEN Loai='QUAN_AN' THEN 'MON' ELSE 'PHONG' END
                                         FROM dbo.DichVuDuLich WHERE DichVuId=@Id);
            IF @Type='MON' AND @Capacity IS NOT NULL
                SELECT 'CAPACITY' AS Error;
            ELSE IF @Item IS NULL
                INSERT dbo.DichVuBangGiaMuc(DichVuId,MaMuc,LoaiMuc,Nhom,Ten,MoTa,GiaVnd,SucChua,AnhPath,ThuTu,HoatDong)
                OUTPUT inserted.MucId SELECT @Id,@Code,@Type,@Group,@Name,@Description,@Price,@Capacity,@Path,@Pos,@Active
                WHERE @Type IS NOT NULL;
            ELSE UPDATE dbo.DichVuBangGiaMuc SET MaMuc=COALESCE(@Code,MaMuc),Ten=@Name,GiaVnd=@Price,ThuTu=@Pos,HoatDong=@Active,
                Nhom=CASE WHEN @HasGroup=1 THEN @Group ELSE Nhom END,
                MoTa=CASE WHEN @HasDescription=1 THEN @Description ELSE MoTa END,
                SucChua=CASE WHEN @HasCapacity=1 THEN @Capacity ELSE SucChua END,
                AnhPath=CASE WHEN @HasPath=1 THEN @Path ELSE AnhPath END
                OUTPUT inserted.MucId WHERE DichVuId=@Id AND MucId=@Item AND LoaiMuc=@Type;
            """, ct, ("Id", id), ("Item", item), ("Code", code), ("Name", f.Ten), ("Price", f.GiaVnd), ("Pos", f.ThuTu), ("Active", f.HoatDong),
            ("Group", f.Nhom), ("Description", f.MoTa), ("Capacity", f.SucChua), ("Path", f.AnhPath),
            ("HasGroup", f.HasGroup), ("HasDescription", f.HasDescription), ("HasCapacity", f.HasCapacity), ("HasPath", f.HasPath));
        if (rows.FirstOrDefault()?.ContainsKey("Error") == true) throw ApiFault.Invalid("Món ăn không có sức chứa phòng.");
        return rows.Count == 0 ? NotFound() : Ok(rows[0]);
    }
}

public sealed record PhotoInput([Required, StringLength(400)] string AnhPath, [StringLength(200)] string? ChuThich,
    [Range(1, 32767)] short ThuTu, bool HoatDong);

public sealed record PriceItemInput([StringLength(40)] string? MaMuc, [Required, StringLength(160)] string Ten,
    [Range(typeof(decimal), "0", "99999999999999")] decimal? GiaVnd, [Range(1, 32767)] short ThuTu, bool HoatDong)
{
    // A legacy PUT doesn't send these fields. Distinguish omission from an intentional null.
    internal bool HasGroup { get; private set; }
    internal bool HasDescription { get; private set; }
    internal bool HasCapacity { get; private set; }
    internal bool HasPath { get; private set; }
    [StringLength(80)] public string? Nhom { get; init { field = value; HasGroup = true; } }
    [StringLength(500)] public string? MoTa { get; init { field = value; HasDescription = true; } }
    [Range(1, 30)] public short? SucChua { get; init { field = value; HasCapacity = true; } }
    [StringLength(400)] public string? AnhPath { get; init { field = value; HasPath = true; } }
}
