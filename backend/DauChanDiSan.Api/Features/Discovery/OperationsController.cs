using System.ComponentModel.DataAnnotations;
using DauChanDiSan.Api.Shared;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace DauChanDiSan.Api.Features.Discovery;

[ApiController, Route("api/quan-tri"), Authorize(Roles = Roles.Admin)]
public sealed class OperationsController(SqlProcedures sql) : ControllerBase
{
    [HttpGet("thong-ke")]
    public async Task<IActionResult> Overview(DateOnly tu, DateOnly den, CancellationToken ct)
    {
        if (tu.Year < 2000 || den < tu || den.Year >= 9999 || den.DayNumber-tu.DayNumber > 365)
            throw ApiFault.Invalid("Chọn khoảng từ 1 đến 366 ngày.");
        var start = tu.ToDateTime(TimeOnly.MinValue).AddHours(-7);
        var end = den.AddDays(1).ToDateTime(TimeOnly.MinValue).AddHours(-7);
        (string Name, object? Value)[] range = [("Start", start), ("End", end)];
        var totals = (await sql.QueryAsync("""
            SELECT (SELECT COUNT(*) FROM dbo.NguoiDung) AS TaiKhoan,
                   (SELECT COUNT(*) FROM dbo.vw_DiSanCongKhai) AS DiSan,
                   (SELECT COUNT(*) FROM dbo.DoiTac WHERE HoatDong=1) AS DoiTac,
                   (SELECT COUNT(*) FROM dbo.DongGopDiSan WHERE TrangThai='CHO_DUYET') AS ChoDuyet,
                   (SELECT COUNT(*) FROM dbo.TinNhanAI WHERE Vai='USER' AND TaoLucUtc>=@Start AND TaoLucUtc<@End) AS LuotHoi,
                   (SELECT COUNT(*) FROM dbo.HanhTrinh WHERE TinNhanAIId IS NOT NULL AND TaoLucUtc>=@Start AND TaoLucUtc<@End) AS DaLuu;
            """, ct, range)).Single();
        var visits = await sql.QueryAsync("""
            SELECT TOP (10) d.Ten, COUNT(*) AS SoLuong FROM dbo.CheckInDiSan c JOIN dbo.DiSan d ON d.DiSanId=c.DiSanId
            WHERE c.ThoiGianUtc>=@Start AND c.ThoiGianUtc<@End GROUP BY d.DiSanId,d.Ten ORDER BY COUNT(*) DESC,d.DiSanId;
            """, ct, range);
        var daily = await sql.QueryAsync("""
            SELECT NgayDiaPhuong AS Ngay, COUNT(*) AS SoLuong FROM dbo.CheckInDiSan
            WHERE ThoiGianUtc>=@Start AND ThoiGianUtc<@End GROUP BY NgayDiaPhuong ORDER BY NgayDiaPhuong;
            """, ct, range);
        var bookings = await sql.QueryAsync("""
            SELECT TrangThai AS Ten, COUNT(*) AS SoLuong FROM dbo.YeuCauThamGia
            WHERE TaoLucUtc>=@Start AND TaoLucUtc<@End GROUP BY TrangThai ORDER BY TrangThai;
            """, ct, range);
        return Ok(new { totals, visits, daily, bookings });
    }

    [HttpGet("don-vi")]
    public async Task<IActionResult> Partners(CancellationToken ct) => Ok(await sql.QueryAsync("""
        SELECT DoiTacId,TinhThanhId,Ten,MoTa,DienThoai,Email,DiaChi,AnhDaiDienPath,HoatDong
        FROM dbo.DoiTac ORDER BY Ten,DoiTacId;
        """, ct));

    [HttpGet("dich-vu")]
    public async Task<IActionResult> Services(CancellationToken ct) => Ok(await sql.QueryAsync("""
        SELECT DichVuId,TinhThanhId,Ten,Slug,Loai,DiaChi,KhuVuc,MoTa,SucChuaPhong,TrangThai
        FROM dbo.DichVuDuLich ORDER BY Ten,DichVuId;
        """, ct));

    [HttpPost("dich-vu"), HttpPut("dich-vu/{id:int}")]
    public async Task<IActionResult> Save(int? id, ServiceInput f, CancellationToken ct)
    {
        if (f.Loai is not ("QUAN_AN" or "KHACH_SAN" or "HOMESTAY") ||
            f.TrangThai is not ("NHAP" or "AN" or "CONG_KHAI") || (f.Loai!="QUAN_AN" && f.SucChuaPhong is null))
            throw ApiFault.Invalid("Kiểm tra loại, trạng thái và sức chứa phòng.");
        var rows = await sql.QueryAsync("""
            IF @Id IS NULL
                INSERT dbo.DichVuDuLich(TinhThanhId,Ten,Slug,Loai,DiaChi,KhuVuc,MoTa,SucChuaPhong,DonViTinh,TrangThai)
                OUTPUT inserted.DichVuId VALUES(@Province,@Name,@Slug,@Kind,@Address,@Area,@Description,@Capacity,@Unit,@Status);
            ELSE
                UPDATE dbo.DichVuDuLich SET TinhThanhId=@Province,Ten=@Name,Slug=@Slug,DiaChi=@Address,
                    KhuVuc=@Area,MoTa=@Description,SucChuaPhong=@Capacity,TrangThai=@Status
                OUTPUT inserted.DichVuId WHERE DichVuId=@Id AND Loai=@Kind;
            """, ct, ("Id",id),("Province",f.TinhThanhId),("Name",f.Ten.Trim()),("Slug",f.Slug),("Kind",f.Loai),
            ("Address",f.DiaChi),("Area",f.KhuVuc),("Description",f.MoTa),("Capacity",f.Loai=="QUAN_AN"?null:f.SucChuaPhong),
            ("Unit",f.Loai=="QUAN_AN"?"NGUOI_BUA":"PHONG_DEM"),("Status",f.TrangThai));
        if(rows.Count==0) throw ApiFault.Invalid("Dịch vụ không tồn tại hoặc đã đổi loại.");
        return Ok(rows[0]);
    }

    [HttpPost("dich-vu/{id:int}/gia")]
    public async Task<IActionResult> Price(int id, PriceInput f, CancellationToken ct)
    {
        await sql.QueryAsync("""
            MERGE dbo.GiaDichVuDuLich WITH (HOLDLOCK) AS a
            USING (SELECT @Id AS Id,@Day AS Ngay) AS b ON a.DichVuId=b.Id AND a.NgayApDung=b.Ngay
            WHEN MATCHED THEN UPDATE SET GiaVnd=@Price,NguonGia=@Source,CapNhatLucUtc=SYSUTCDATETIME()
            WHEN NOT MATCHED THEN INSERT(DichVuId,NgayApDung,GiaVnd,NguonGia) VALUES(@Id,@Day,@Price,@Source);
            """, ct, ("Id",id),("Day",f.Ngay.ToDateTime(TimeOnly.MinValue)),("Price",f.Gia),("Source",f.Nguon));
        return NoContent();
    }
}

public sealed record ServiceInput([Range(1,int.MaxValue)] int TinhThanhId,[Required,StringLength(200)] string Ten,
    [Required,StringLength(160),RegularExpression("[a-z0-9]+(?:-[a-z0-9]+)*")] string Slug,[Required] string Loai,
    [Required,StringLength(250)] string DiaChi,[StringLength(120)] string? KhuVuc,[StringLength(1000)] string? MoTa,
    [Range(1,30)] short? SucChuaPhong,[Required] string TrangThai);
public sealed record PriceInput(DateOnly Ngay,[Range(typeof(decimal),"0","99999999999999")] decimal Gia,[StringLength(300)] string? Nguon);
