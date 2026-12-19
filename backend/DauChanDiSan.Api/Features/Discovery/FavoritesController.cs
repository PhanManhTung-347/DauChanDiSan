using System.ComponentModel.DataAnnotations;
using DauChanDiSan.Api.Shared;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace DauChanDiSan.Api.Features.Discovery;

[ApiController, Route("api/yeu-thich"), Authorize(Policy = Roles.Account)]
public sealed class FavoritesController(
    SqlProcedures sql, CurrentUser user, IWebHostEnvironment environment, IConfiguration? config = null) : ControllerBase
{
    private bool IncludeDemo => CatalogVisibility.IncludeDemo(environment, config);
    // Reuse directory visibility, cover and pricing rules. Only expose public records, even for old saves.
    private const string Saved = "WITH Services AS (\n" + TravelDirectoryController.Listing + "\n), Saved AS (\n" + """
        SELECT 'DI_SAN' AS Loai, d.DiSanId AS Id, d.Ten, d.Slug, d.TinhThanhId, d.TinhThanh,
               d.LoaiDiSan AS PhanLoai, d.AnhBiaPath, d.GiaVeThamKhao AS Gia, 'NGUOI_LUOT' AS DonVi, f.LuuLucUtc
        FROM dbo.DiSanYeuThich f JOIN dbo.vw_DiSanCongKhai d ON d.DiSanId = f.DiSanId
        WHERE f.NguoiDungId = @User
        UNION ALL
        SELECT 'TRAI_NGHIEM', x.TraiNghiemId, x.Ten, x.Slug, x.TinhThanhId, t.Ten,
               x.TenDoiTac, x.AnhBiaPath, x.GiaMoiNguoi, 'NGUOI_LUOT', f.LuuLucUtc
        FROM dbo.TraiNghiemYeuThich f JOIN dbo.vw_TraiNghiemCongKhai x ON x.TraiNghiemId = f.TraiNghiemId
        LEFT JOIN dbo.TinhThanh t ON t.TinhThanhId = x.TinhThanhId
        WHERE f.NguoiDungId = @User
        UNION ALL
        SELECT CASE WHEN s.Loai = 'QUAN_AN' THEN 'AN_UONG' ELSE 'LUU_TRU' END,
               s.DichVuId, s.Ten, s.Slug, s.TinhThanhId, s.TinhThanh,
               CASE s.Loai WHEN 'HOMESTAY' THEN N'Homestay' WHEN 'QUAN_AN' THEN N'Quán ăn' ELSE N'Khách sạn' END,
               s.AnhBia, s.GiaTuVnd, s.DonViGia, f.LuuLucUtc
        FROM dbo.DichVuYeuThich f JOIN Services s ON s.DichVuId = f.DichVuId
        WHERE f.NguoiDungId = @User
    )
    """;

    [HttpGet("trang-thai")]
    public async Task<IActionResult> State(CancellationToken ct) =>
        Ok(await sql.QueryAsync(Saved + " SELECT Loai, Id FROM Saved", ct,
            ("User", user.Id), ("Demo", IncludeDemo)));

    [HttpGet("thong-ke")]
    public async Task<IActionResult> Stats(CancellationToken ct)
    {
        var rows = await sql.QueryAsync(Saved + """

            SELECT Loai, TinhThanhId, TinhThanh, COUNT(*) AS SoLuong
            FROM Saved GROUP BY Loai, TinhThanhId, TinhThanh ORDER BY TinhThanh
            """, ct, ("User", user.Id), ("Demo", IncludeDemo));
        var nhom = rows.GroupBy(r => (string)r["Loai"]!).Select(g => new
            { loai = g.Key, soLuong = g.Sum(r => (int)r["SoLuong"]!) }).ToList();
        var tinhThanh = rows.Where(r => r["TinhThanhId"] != null)
            .Select(r => new { tinhThanhId = r["TinhThanhId"], ten = r["TinhThanh"] }).Distinct();
        return Ok(new { tong = nhom.Sum(g => g.soLuong), nhom, tinhThanh });
    }

    [HttpGet("toi")]
    public async Task<IActionResult> List([FromQuery] string? loai = null, [FromQuery, Range(1, int.MaxValue)] int? tinhThanhId = null,
        [FromQuery, StringLength(100)] string? q = null, [FromQuery] string sapXep = "MOI",
        [FromQuery, Range(1, 5000)] int trang = 1, [FromQuery, Range(1, 50)] int kichThuoc = 12, CancellationToken ct = default)
    {
        if (loai != null) _ = Target(loai);
        if (sapXep is not ("MOI" or "CU" or "TEN")) throw ApiFault.Invalid("Thứ tự sắp xếp không hợp lệ.");
        var rows = await sql.QueryAsync(Saved + """
            , Matches AS (
                SELECT * FROM Saved WHERE (@Kind IS NULL OR Loai = @Kind)
                  AND (@City IS NULL OR TinhThanhId = @City)
                  AND (@Search IS NULL OR CHARINDEX(
                        REPLACE(CONVERT(nvarchar(100), @Search), N'đ', N'd') COLLATE Latin1_General_100_CI_AI_SC,
                        REPLACE(CONCAT(Ten, N' ', TinhThanh, N' ', PhanLoai), N'đ', N'd') COLLATE Latin1_General_100_CI_AI_SC) > 0)
            ), Results AS (
                SELECT *, ROW_NUMBER() OVER (ORDER BY CASE WHEN @Sort = 'TEN' THEN Ten END COLLATE Vietnamese_100_CI_AI,
                    CASE WHEN @Sort = 'CU' THEN LuuLucUtc END, LuuLucUtc DESC, Loai, Id) AS RowNum FROM Matches
            )
            SELECT r.Loai, r.Id, r.Ten, r.Slug, r.TinhThanhId, r.TinhThanh, r.PhanLoai,
                   r.AnhBiaPath, r.Gia, r.DonVi, r.LuuLucUtc, n.Tong
            FROM (SELECT COUNT(*) AS Tong FROM Matches) n
            LEFT JOIN Results r ON r.RowNum BETWEEN @Skip + 1 AND @Skip + @Size ORDER BY r.RowNum
            """, ct, ("User", user.Id), ("Demo", IncludeDemo), ("Kind", loai), ("City", tinhThanhId),
            ("Search", q?.Trim()), ("Sort", sapXep), ("Skip", (trang - 1) * kichThuoc), ("Size", kichThuoc));
        var tong = (int)rows[0]["Tong"]!;
        var muc = rows.Where(row => row["Id"] != null).ToList();
        foreach (var row in muc) row.Remove("Tong");
        return Ok(new { muc, tong, trang, kichThuoc });
    }

    // SQL identifiers are fixed by this allowlist, never taken from route text.
    private static (string Table, string Column, string Source) Target(string loai) => loai switch
    {
        "DI_SAN" => ("DiSanYeuThich", "DiSanId", "SELECT DiSanId FROM dbo.vw_DiSanCongKhai"),
        "TRAI_NGHIEM" => ("TraiNghiemYeuThich", "TraiNghiemId", "SELECT TraiNghiemId FROM dbo.vw_TraiNghiemCongKhai"),
        "LUU_TRU" => ("DichVuYeuThich", "DichVuId", "SELECT DichVuId FROM dbo.vw_DichVuDuLichCongKhai WHERE Loai IN ('KHACH_SAN','HOMESTAY') AND (@Demo = 1 OR LaDuLieuDemo = 0)"),
        "AN_UONG" => ("DichVuYeuThich", "DichVuId", "SELECT DichVuId FROM dbo.vw_DichVuDuLichCongKhai WHERE Loai = 'QUAN_AN' AND (@Demo = 1 OR LaDuLieuDemo = 0)"),
        _ => throw ApiFault.Invalid("Loại địa điểm không hợp lệ.")
    };

    [HttpPut("{loai}/{id:int:min(1)}")]
    public async Task<IActionResult> Add(string loai, int id, CancellationToken ct)
    {
        var (table, column, source) = Target(loai);
        var result = await sql.QueryAsync($"""
            IF EXISTS (SELECT 1 FROM ({source}) d WHERE d.{column} = @Id)
            BEGIN
                INSERT dbo.{table} (NguoiDungId, {column}) SELECT @User, @Id
                WHERE NOT EXISTS (SELECT 1 FROM dbo.{table} WITH (UPDLOCK,HOLDLOCK)
                    WHERE NguoiDungId = @User AND {column} = @Id);
                SELECT 1 AS Saved;
            END
            """, ct, ("Id", id), ("User", user.Id), ("Demo", IncludeDemo));
        if (result.Count == 0) throw ApiFault.Missing("Mục bạn muốn lưu không còn công khai.");
        return NoContent();
    }

    [HttpDelete("{loai}/{id:int:min(1)}")]
    public async Task<IActionResult> Remove(string loai, int id, CancellationToken ct)
    {
        var (table, column, _) = Target(loai);
        var typeCheck = loai switch
        {
            "LUU_TRU" => " AND @Id IN (SELECT DichVuId FROM dbo.DichVuDuLich WHERE Loai IN ('KHACH_SAN','HOMESTAY'))",
            "AN_UONG" => " AND @Id IN (SELECT DichVuId FROM dbo.DichVuDuLich WHERE Loai = 'QUAN_AN')",
            _ => ""
        };
        await sql.QueryAsync($"DELETE dbo.{table} WHERE NguoiDungId = @User AND {column} = @Id" + typeCheck,
            ct, ("Id", id), ("User", user.Id));
        return NoContent();
    }
}
