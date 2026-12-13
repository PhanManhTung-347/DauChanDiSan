using System.ComponentModel.DataAnnotations;
using DauChanDiSan.Api.Shared;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace DauChanDiSan.Api.Features.Discovery;

[ApiController, Route("api/quan-tri/dich-vu/{id:int}/danh-muc"), Authorize(Roles=Roles.Admin)]
public sealed class ServiceCatalogController(SqlProcedures sql,IWebHostEnvironment env) : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> Read(int id,CancellationToken ct)
    {
        var photos=await sql.QueryAsync("SELECT AnhId,AnhPath,ChuThich,ThuTu,HoatDong FROM dbo.DichVuHinhAnh WHERE DichVuId=@Id ORDER BY ThuTu;",ct,("Id",id));
        var items=await sql.QueryAsync("SELECT MucId,MaMuc,Ten,GiaVnd,ThuTu,HoatDong FROM dbo.DichVuBangGiaMuc WHERE DichVuId=@Id ORDER BY ThuTu,MucId;",ct,("Id",id));
        var dir=Path.Combine(env.WebRootPath,"images","dich-vu");
        var assets=Directory.Exists(dir)?Directory.EnumerateFiles(dir,"*",SearchOption.AllDirectories)
            .Where(f=>Path.GetExtension(f).ToLowerInvariant() is ".jpg" or ".png" or ".webp" or ".svg")
            .Select(f=>"/images/dich-vu/"+Path.GetRelativePath(dir,f).Replace(Path.DirectorySeparatorChar,'/')).Order().ToArray():[];
        return Ok(new {photos,items,assets});
    }

    [HttpPost("anh"),HttpPut("anh/{photo:int}")]
    public async Task<IActionResult> SavePhoto(int id,int? photo,PhotoInput f,CancellationToken ct)
    {
        var path=Path.Combine(env.WebRootPath,f.AnhPath.TrimStart('/'));
        if(!System.IO.File.Exists(path)) throw ApiFault.Invalid("Chọn ảnh có trong bộ ảnh dịch vụ.");
        var rows=await sql.QueryAsync("""
            IF @Photo IS NULL
                INSERT dbo.DichVuHinhAnh(DichVuId,AnhPath,ChuThich,ThuTu,HoatDong)
                OUTPUT inserted.AnhId VALUES(@Id,@Path,@Text,@Pos,@Active);
            ELSE UPDATE dbo.DichVuHinhAnh SET AnhPath=@Path,ChuThich=@Text,ThuTu=@Pos,HoatDong=@Active
                OUTPUT inserted.AnhId WHERE DichVuId=@Id AND AnhId=@Photo;
            """,ct,("Id",id),("Photo",photo),("Path",f.AnhPath),("Text",f.ChuThich),("Pos",f.ThuTu),("Active",f.HoatDong));
        return rows.Count==0?NotFound():Ok(rows[0]);
    }

    [HttpPost("muc"),HttpPut("muc/{item:int}")]
    public async Task<IActionResult> SaveItem(int id,int? item,PriceItemInput f,CancellationToken ct)
    {
        var rows=await sql.QueryAsync("""
            IF @Item IS NULL
                INSERT dbo.DichVuBangGiaMuc(DichVuId,MaMuc,LoaiMuc,Ten,GiaVnd,ThuTu,HoatDong)
                OUTPUT inserted.MucId SELECT DichVuId,@Code,CASE WHEN Loai='QUAN_AN' THEN 'MON' ELSE 'PHONG' END,@Name,@Price,@Pos,@Active
                FROM dbo.DichVuDuLich WHERE DichVuId=@Id;
            ELSE UPDATE dbo.DichVuBangGiaMuc SET MaMuc=@Code,Ten=@Name,GiaVnd=@Price,ThuTu=@Pos,HoatDong=@Active
                OUTPUT inserted.MucId WHERE DichVuId=@Id AND MucId=@Item;
            """,ct,("Id",id),("Item",item),("Code",f.MaMuc),("Name",f.Ten),("Price",f.GiaVnd),("Pos",f.ThuTu),("Active",f.HoatDong));
        return rows.Count==0?NotFound():Ok(rows[0]);
    }
}
public sealed record PhotoInput([Required,StringLength(400),RegularExpression(@"/images/dich-vu/(?:[A-Za-z0-9_-]+/)*[A-Za-z0-9_-]+\.(?:jpg|png|webp|svg)")] string AnhPath,
    [StringLength(200)] string? ChuThich,[Range(1,32767)] short ThuTu,bool HoatDong);
public sealed record PriceItemInput([Required,StringLength(40)] string MaMuc,[Required,StringLength(160)] string Ten,
    [Range(typeof(decimal),"0","99999999999999")] decimal? GiaVnd,[Range(1,32767)] short ThuTu,bool HoatDong);
