using System.ComponentModel.DataAnnotations;
using DauChanDiSan.Api.Data;
using DauChanDiSan.Api.Extensions;
using DauChanDiSan.Api.Features.Trips.DTOs;
using DauChanDiSan.Api.Helpers;
using DauChanDiSan.Api.Shared;
using DauChanDiSan.Api.Validation;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace DauChanDiSan.Api.Features.Trips;

[ApiController, Route("api/hanh-trinh"), Authorize(Policy = Roles.Account)]
public sealed partial class TripsController(
    DauChanDiSanDbContext db, SqlProcedures sql, CurrentUser user, IWebHostEnvironment environment,
    IConfiguration? config = null) : ControllerBase
{
    private bool IncludeDemo => CatalogVisibility.IncludeDemo(environment, config);
    [HttpGet]
    public async Task<IActionResult> List([FromQuery, Range(1, 5000)] int trang = 1, CancellationToken ct = default)
    {
        var rawStatus = Request?.Query["trangThai"].ToString().Trim();
        var status = rawStatus is "LEN_KE_HOACH" or "DANG_DI" or "HOAN_THANH" or "DA_HUY" ? rawStatus : null;
        var rawQuery = Request?.Query["q"].ToString().Trim();
        var q = string.IsNullOrWhiteSpace(rawQuery) ? null : rawQuery.Length > 100 ? rawQuery[..100] : rawQuery;

        var countRows = await sql.QueryAsync("""
            SELECT TrangThai, COUNT(*) AS SoLuong
            FROM dbo.HanhTrinh
            WHERE NguoiDungId = @User
            GROUP BY TrangThai;
            """, ct, ("User", user.Id));

        var statusCounts = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase)
        {
            ["LEN_KE_HOACH"] = 0,
            ["DANG_DI"] = 0,
            ["HOAN_THANH"] = 0,
            ["DA_HUY"] = 0,
        };
        var totalAll = 0;
        foreach (var row in countRows)
        {
            var key = row["TrangThai"]?.ToString();
            var count = Convert.ToInt32(row["SoLuong"] ?? 0);
            totalAll += count;
            if (key is not null && statusCounts.ContainsKey(key))
                statusCounts[key] = count;
        }

        var filteredTotal = status is null && q is null
            ? totalAll
            : Convert.ToInt32((await sql.QueryAsync("""
                SELECT COUNT(*) AS Tong
                FROM dbo.HanhTrinh h
                WHERE h.NguoiDungId = @User
                  AND (@Status IS NULL OR h.TrangThai = @Status)
                  AND (@Q IS NULL OR CHARINDEX(
                      @Q COLLATE Latin1_General_100_CI_AI_SC,
                      CONCAT(h.TieuDe, N' ', COALESCE(h.MoTa, N'')) COLLATE Latin1_General_100_CI_AI_SC) > 0);
                """, ct, ("User", user.Id), ("Status", status), ("Q", q))).Single()["Tong"] ?? 0);

        var rows = await sql.QueryAsync("""
            SELECT h.HanhTrinhId, h.NguoiDungId, h.TieuDe, h.MoTa, h.NgayBatDau, h.NgayKetThuc,
                   h.TrangThai, h.AnhBiaPath, h.VideoPath, h.TinNhanAIId AS TinNhanAiid,
                   h.TaoLucUtc, h.PhienBan,
                   COALESCE(st.SoDiem, 0) AS SoDiem,
                   st.SoDaDi, st.SoBoQua, st.SoXacThuc, st.DiemTiepTheo,
                   COALESCE(st.TamTinhVnd, 0) AS TamTinhVnd,
                   COALESCE(st.SoDiemChuaCoGia, 0) AS SoDiemChuaCoGia,
                   COALESCE(ci.SoCheckIn, 0) AS SoCheckIn,
                   COALESCE(nk.SoNhatKy, 0) AS SoNhatKy,
                   firstStop.AnhGoiYPath,
                   firstStop.SlugGoiY,
                   firstStop.DiemDauTien
            FROM dbo.HanhTrinh h
            OUTER APPLY (
                SELECT COUNT(*) AS SoDiem,
                       COUNT(CASE WHEN x.TrangThaiDiem IN ('DA_DI','XAC_THUC') THEN 1 END) AS SoDaDi,
                       COUNT(CASE WHEN x.TrangThaiDiem = 'XAC_THUC' THEN 1 END) AS SoXacThuc,
                       COUNT(CASE WHEN x.TrangThaiDiem = 'BO_QUA' THEN 1 END) AS SoBoQua,
                       MAX(CASE WHEN x.TrangThaiDiem = 'CHUA_DEN' AND x.Lan = 1 THEN x.Ten END) AS DiemTiepTheo,
                       SUM(x.GiaVnd * COALESCE(x.SoLuongTinhGia, 1)) AS TamTinhVnd,
                       COUNT(CASE WHEN x.GiaVnd IS NULL THEN 1 END) AS SoDiemChuaCoGia
                FROM (
                    SELECT td.TrangThaiDiem, COALESCE(d.Ten, e.Ten, s.Ten) AS Ten, p.SoLuongTinhGia,
                           COALESCE(p.DonGiaDuKienVnd, d.GiaVeThamKhao, e.GiaMoiNguoi, sg.GiaVnd) AS GiaVnd,
                           ROW_NUMBER() OVER (PARTITION BY td.TrangThaiDiem ORDER BY p.NgayDuKien, p.ThuTu) AS Lan
                    FROM dbo.DiemHanhTrinh p
                    JOIN dbo.vw_TienDoDiemHanhTrinh td ON td.DiemHanhTrinhId = p.DiemHanhTrinhId
                    LEFT JOIN dbo.DiSan d ON d.DiSanId = p.DiSanId
                    LEFT JOIN dbo.TraiNghiem e ON e.TraiNghiemId = p.TraiNghiemId
                    LEFT JOIN dbo.DichVuDuLich s ON s.DichVuId = p.DichVuId
                    OUTER APPLY (
                        SELECT TOP (1) g.GiaVnd
                        FROM dbo.GiaDichVuDuLich g
                        WHERE g.DichVuId = p.DichVuId
                          AND g.NgayApDung <= CONVERT(date, DATEADD(MINUTE, 420, SYSUTCDATETIME()))
                        ORDER BY g.NgayApDung DESC
                    ) sg
                    WHERE p.HanhTrinhId = h.HanhTrinhId
                ) x
            ) st
            OUTER APPLY (
                SELECT COUNT(*) AS SoCheckIn
                FROM dbo.HanhTrinhCheckIn c
                WHERE c.HanhTrinhId = h.HanhTrinhId
            ) ci
            OUTER APPLY (
                SELECT COUNT(*) AS SoNhatKy
                FROM dbo.NhatKyHanhTrinh n
                WHERE n.HanhTrinhId = h.HanhTrinhId
            ) nk
            OUTER APPLY (
                SELECT TOP (1)
                       COALESCE(
                           CASE WHEN d.AnhBiaPath IS NOT NULL AND d.AnhBiaPath NOT LIKE N'demo/%' THEN d.AnhBiaPath END,
                           CASE WHEN e.AnhBiaPath IS NOT NULL AND e.AnhBiaPath NOT LIKE N'demo/%' THEN e.AnhBiaPath END,
                           CASE WHEN ed.AnhBiaPath IS NOT NULL AND ed.AnhBiaPath NOT LIKE N'demo/%' THEN ed.AnhBiaPath END,
                           CASE WHEN sa.AnhPath IS NOT NULL AND sa.AnhPath NOT LIKE N'demo/%' THEN sa.AnhPath END
                       ) AS AnhGoiYPath,
                       COALESCE(d.Slug, ed.Slug) AS SlugGoiY,
                       COALESCE(d.Ten, e.Ten, s.Ten) AS DiemDauTien
                FROM dbo.DiemHanhTrinh p
                LEFT JOIN dbo.DiSan d ON d.DiSanId = p.DiSanId
                LEFT JOIN dbo.TraiNghiem e ON e.TraiNghiemId = p.TraiNghiemId
                LEFT JOIN dbo.DiSan ed ON ed.DiSanId = e.DiSanId
                LEFT JOIN dbo.DichVuDuLich s ON s.DichVuId = p.DichVuId
                OUTER APPLY (
                    SELECT TOP (1) a.AnhPath
                    FROM dbo.DichVuHinhAnh a
                    WHERE a.DichVuId = s.DichVuId AND a.HoatDong = 1
                    ORDER BY a.ThuTu, a.AnhId
                ) sa
                WHERE p.HanhTrinhId = h.HanhTrinhId
                ORDER BY p.NgayDuKien, p.ThuTu
            ) firstStop
            WHERE h.NguoiDungId = @User
              AND (@Status IS NULL OR h.TrangThai = @Status)
              AND (@Q IS NULL OR CHARINDEX(
                  @Q COLLATE Latin1_General_100_CI_AI_SC,
                  CONCAT(h.TieuDe, N' ', COALESCE(h.MoTa, N'')) COLLATE Latin1_General_100_CI_AI_SC) > 0)
            ORDER BY h.HanhTrinhId DESC
            OFFSET @Skip ROWS FETCH NEXT 30 ROWS ONLY;
            """, ct, ("User", user.Id), ("Status", status), ("Q", q), ("Skip", (trang - 1) * 30));

        return Ok(new
        {
            tong = filteredTotal,
            trang,
            kichThuoc = 30,
            muc = rows,
            demTrangThai = new
            {
                tatCa = totalAll,
                lenKeHoach = statusCounts["LEN_KE_HOACH"],
                dangDi = statusCounts["DANG_DI"],
                hoanThanh = statusCounts["HOAN_THANH"],
                daHuy = statusCounts["DA_HUY"],
            }
        });
    }

    [HttpGet("danh-muc-diem")]
    public async Task<IActionResult> Options([FromQuery] string? loai,
        [FromQuery, StringLength(100)] string? q, [FromQuery, Range(1, int.MaxValue)] int? id,
        [FromQuery, Range(1, 5000)] int trang = 1, CancellationToken ct = default)
    {
        var daLuuRaw = Request?.Query["daLuu"].ToString();
        var daLuu = string.Equals(daLuuRaw, "true", StringComparison.OrdinalIgnoreCase) || daLuuRaw == "1";

        if (daLuu)
        {
            if (!string.IsNullOrWhiteSpace(loai) &&
                loai is not ("TAT_CA" or "DI_SAN" or "TRAI_NGHIEM" or "LUU_TRU" or "AN_UONG" or "DICH_VU"))
                throw ApiFault.Invalid("Loại điểm đến không hợp lệ.");

            var tables = (await sql.QueryAsync("""
                SELECT CASE WHEN OBJECT_ID(N'dbo.DiSanYeuThich', 'U') IS NOT NULL THEN 1 ELSE 0 END AS HasDiSan,
                       CASE WHEN OBJECT_ID(N'dbo.TraiNghiemYeuThich', 'U') IS NOT NULL THEN 1 ELSE 0 END AS HasTraiNghiem,
                       CASE WHEN OBJECT_ID(N'dbo.DichVuYeuThich', 'U') IS NOT NULL THEN 1 ELSE 0 END AS HasDichVu;
                """, ct)).Single();

            var parts = new List<string>(3);
            if (Convert.ToInt32(tables["HasDiSan"] ?? 0) == 1)
            {
                parts.Add("""
                    SELECT d.DiSanId AS Id, 'DI_SAN' AS Loai, d.Ten, d.DiaChi, d.ViDo, d.KinhDo,
                           d.GiaVeThamKhao AS GiaVnd, 'NGUOI_LUOT' AS DonViTinh,
                           CONVERT(bit, 0) AS LaDuLieuDemo,
                           d.AnhBiaPath, d.Slug, d.TinhThanh
                    FROM dbo.vw_DiSanCongKhai d
                    WHERE EXISTS (
                        SELECT 1 FROM dbo.DiSanYeuThich f
                        WHERE f.NguoiDungId = @User AND f.DiSanId = d.DiSanId
                    )
                    """);
            }
            if (Convert.ToInt32(tables["HasTraiNghiem"] ?? 0) == 1)
            {
                parts.Add("""
                    SELECT e.TraiNghiemId AS Id, 'TRAI_NGHIEM' AS Loai, e.Ten, e.DiaDiemTapTrung AS DiaChi,
                           d.ViDo, d.KinhDo, e.GiaMoiNguoi AS GiaVnd, 'NGUOI_LUOT' AS DonViTinh,
                           CONVERT(bit, 0) AS LaDuLieuDemo,
                           COALESCE(
                               CASE WHEN e.AnhBiaPath IS NOT NULL AND e.AnhBiaPath NOT LIKE N'demo/%' THEN e.AnhBiaPath END,
                               CASE WHEN d.AnhBiaPath IS NOT NULL AND d.AnhBiaPath NOT LIKE N'demo/%' THEN d.AnhBiaPath END
                           ) AS AnhBiaPath, e.Slug, d.TinhThanh
                    FROM dbo.vw_TraiNghiemCongKhai e
                    JOIN dbo.vw_DiSanCongKhai d ON d.DiSanId = e.DiSanId
                    WHERE EXISTS (
                        SELECT 1 FROM dbo.TraiNghiemYeuThich f
                        WHERE f.NguoiDungId = @User AND f.TraiNghiemId = e.TraiNghiemId
                    )
                    """);
            }
            if (Convert.ToInt32(tables["HasDichVu"] ?? 0) == 1)
            {
                parts.Add("""
                    SELECT s.DichVuId AS Id,
                           CASE WHEN s.Loai='QUAN_AN' THEN 'AN_UONG' ELSE 'LUU_TRU' END AS Loai,
                           s.Ten, s.DiaChi, s.ViDo, s.KinhDo, g.GiaVnd, s.DonViTinh, s.LaDuLieuDemo,
                           a.AnhPath AS AnhBiaPath, s.Slug, s.TenTinhThanh AS TinhThanh
                    FROM dbo.vw_DichVuDuLichCongKhai s
                    OUTER APPLY (
                        SELECT TOP (1) GiaVnd FROM dbo.GiaDichVuDuLich
                        WHERE DichVuId=s.DichVuId
                          AND NgayApDung<=CONVERT(date, DATEADD(MINUTE,420,SYSUTCDATETIME()))
                        ORDER BY NgayApDung DESC
                    ) g
                    OUTER APPLY (
                        SELECT TOP (1) AnhPath FROM dbo.DichVuHinhAnh
                        WHERE DichVuId=s.DichVuId AND HoatDong=1
                        ORDER BY ThuTu, AnhId
                    ) a
                    WHERE (@Demo=1 OR s.LaDuLieuDemo=0)
                      AND EXISTS (
                          SELECT 1 FROM dbo.DichVuYeuThich f
                          WHERE f.NguoiDungId = @User AND f.DichVuId = s.DichVuId
                      )
                    """);
            }

            if (parts.Count == 0)
                return Ok(new { muc = Array.Empty<object>(), coTrangSau = false });

            var normalizedLoai = string.IsNullOrWhiteSpace(loai) || loai == "TAT_CA" ? null : loai;
            var favoriteSql = $"""
                WITH Diem AS (
                    {string.Join("\nUNION ALL\n", parts)}
                )
                SELECT Id, Loai, Ten, DiaChi, ViDo, KinhDo, GiaVnd, DonViTinh, LaDuLieuDemo, AnhBiaPath, Slug, TinhThanh
                FROM Diem
                WHERE (@Loai IS NULL OR Loai=@Loai OR (@Loai='DICH_VU' AND Loai IN ('LUU_TRU','AN_UONG')))
                  AND (@Id IS NULL OR Id=@Id)
                  AND (@Q IS NULL OR CHARINDEX(
                    @Q COLLATE Latin1_General_100_CI_AI_SC,
                    CONCAT(Ten,N' ',COALESCE(DiaChi,N''),N' ',COALESCE(TinhThanh,N'')) COLLATE Latin1_General_100_CI_AI_SC)>0)
                ORDER BY Ten, Loai, Id OFFSET @Skip ROWS FETCH NEXT 31 ROWS ONLY;
                """;

            var favRows = await sql.QueryAsync(favoriteSql, ct,
                ("User", user.Id),
                ("Loai", normalizedLoai),
                ("Id", id),
                ("Q", string.IsNullOrWhiteSpace(q) ? null : q.Trim()),
                ("Demo", IncludeDemo),
                ("Skip", (trang - 1) * 30));
            return Ok(new { muc = favRows.Take(30), coTrangSau = favRows.Count > 30 });
        }

        // A directory link knows the service ID, not whether it is food or lodging.
        if (loai is not ("DI_SAN" or "TRAI_NGHIEM" or "LUU_TRU" or "AN_UONG") && !(loai == "DICH_VU" && id.HasValue))
            throw ApiFault.Invalid("Hãy chọn loại điểm đến.");

        var rows = await sql.QueryAsync("""
            WITH Diem AS (
                SELECT d.DiSanId AS Id, 'DI_SAN' AS Loai, d.Ten, d.DiaChi, d.ViDo, d.KinhDo,
                       d.GiaVeThamKhao AS GiaVnd, 'NGUOI_LUOT' AS DonViTinh,
                       CONVERT(bit, 0) AS LaDuLieuDemo,
                       d.AnhBiaPath, d.Slug, d.TinhThanh
                FROM dbo.vw_DiSanCongKhai d
                UNION ALL
                SELECT e.TraiNghiemId, 'TRAI_NGHIEM', e.Ten, e.DiaDiemTapTrung, d.ViDo, d.KinhDo,
                       e.GiaMoiNguoi, 'NGUOI_LUOT', CONVERT(bit, 0),
                       COALESCE(
                           CASE WHEN e.AnhBiaPath IS NOT NULL AND e.AnhBiaPath NOT LIKE N'demo/%' THEN e.AnhBiaPath END,
                           CASE WHEN d.AnhBiaPath IS NOT NULL AND d.AnhBiaPath NOT LIKE N'demo/%' THEN d.AnhBiaPath END
                       ), e.Slug, d.TinhThanh
                FROM dbo.vw_TraiNghiemCongKhai e JOIN dbo.vw_DiSanCongKhai d ON d.DiSanId=e.DiSanId
                UNION ALL
                SELECT s.DichVuId, CASE WHEN s.Loai='QUAN_AN' THEN 'AN_UONG' ELSE 'LUU_TRU' END,
                       s.Ten, s.DiaChi, s.ViDo, s.KinhDo, g.GiaVnd, s.DonViTinh, s.LaDuLieuDemo,
                       a.AnhPath, s.Slug, s.TenTinhThanh
                FROM dbo.vw_DichVuDuLichCongKhai s
                OUTER APPLY (
                    SELECT TOP (1) GiaVnd FROM dbo.GiaDichVuDuLich
                    WHERE DichVuId=s.DichVuId
                      AND NgayApDung<=CONVERT(date, DATEADD(MINUTE,420,SYSUTCDATETIME()))
                    ORDER BY NgayApDung DESC
                ) g
                OUTER APPLY (
                    SELECT TOP (1) AnhPath FROM dbo.DichVuHinhAnh
                    WHERE DichVuId=s.DichVuId AND HoatDong=1
                    ORDER BY ThuTu, AnhId
                ) a
                WHERE @Demo=1 OR s.LaDuLieuDemo=0
            )
            SELECT Id, Loai, Ten, DiaChi, ViDo, KinhDo, GiaVnd, DonViTinh, LaDuLieuDemo, AnhBiaPath, Slug, TinhThanh
            FROM Diem
            WHERE (Loai=@Loai OR (@Loai='DICH_VU' AND Loai IN ('LUU_TRU','AN_UONG')))
              AND (@Id IS NULL OR Id=@Id) AND (@Q IS NULL OR CHARINDEX(
                @Q COLLATE Latin1_General_100_CI_AI_SC,
                CONCAT(Ten,N' ',COALESCE(DiaChi,N''),N' ',COALESCE(TinhThanh,N'')) COLLATE Latin1_General_100_CI_AI_SC)>0)
            ORDER BY Ten, Id OFFSET @Skip ROWS FETCH NEXT 31 ROWS ONLY;
            """, ct, ("Loai", loai), ("Id", id), ("Q", string.IsNullOrWhiteSpace(q) ? null : q.Trim()),
            ("Demo", IncludeDemo), ("Skip", (trang - 1) * 30));
        return Ok(new { muc = rows.Take(30), coTrangSau = rows.Count > 30 });
    }

    [HttpGet("{id:long}")]
    public async Task<IActionResult> Detail(long id, CancellationToken ct)
    {
        // Keep the header/version and stops from the same revision across these reads.
        await using var tx = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.RepeatableRead, ct);
        var trip = await db.HanhTrinhs.AsNoTracking()
            .SingleOrDefaultAsync(x => x.HanhTrinhId == id && x.NguoiDungId == user.Id, ct)
            ?? throw ApiFault.Missing("Hành trình không tồn tại.");
        var points = await sql.QueryAsync("""
            SELECT p.DiemHanhTrinhId, p.NgayDuKien, p.ThuTu, p.DiSanId, p.TraiNghiemId, p.DichVuId,
                   p.GioDuKien, p.GhiChu,
                   COALESCE(p.DonGiaDuKienVnd, d.GiaVeThamKhao, e.GiaMoiNguoi, sg.GiaVnd) AS DonGiaVnd,
                   CASE WHEN COALESCE(p.DonGiaDuKienVnd, d.GiaVeThamKhao, e.GiaMoiNguoi, sg.GiaVnd) IS NOT NULL
                        THEN COALESCE(p.SoLuongTinhGia, 1) END AS SoLuongTinhGia,
                   CASE WHEN COALESCE(p.DonGiaDuKienVnd, d.GiaVeThamKhao, e.GiaMoiNguoi, sg.GiaVnd) IS NOT NULL
                        THEN COALESCE(p.DonViTinhGia, CASE WHEN p.DichVuId IS NOT NULL THEN s.DonViTinh ELSE 'NGUOI_LUOT' END) END AS DonViTinhGia,
                   COALESCE(d.Ten,e.Ten,s.Ten) AS Ten,
                   CASE WHEN p.DiSanId IS NOT NULL THEN 'DI_SAN'
                        WHEN p.TraiNghiemId IS NOT NULL THEN 'TRAI_NGHIEM'
                        WHEN s.Loai='QUAN_AN' THEN 'AN_UONG' ELSE 'LUU_TRU' END AS Loai,
                   COALESCE(d.DiaChi,e.DiaDiemTapTrung,s.DiaChi) AS DiaChi,
                   COALESCE(d.ViDo,ed.ViDo,s.ViDo) AS ViDo, COALESCE(d.KinhDo,ed.KinhDo,s.KinhDo) AS KinhDo,
                   COALESCE(s.LaDuLieuDemo,CONVERT(bit,0)) AS LaDuLieuDemo,
                   COALESCE(
                       CASE WHEN d.AnhBiaPath IS NOT NULL AND d.AnhBiaPath NOT LIKE N'demo/%' THEN d.AnhBiaPath END,
                       CASE WHEN e.AnhBiaPath IS NOT NULL AND e.AnhBiaPath NOT LIKE N'demo/%' THEN e.AnhBiaPath END,
                       CASE WHEN ed.AnhBiaPath IS NOT NULL AND ed.AnhBiaPath NOT LIKE N'demo/%' THEN ed.AnhBiaPath END,
                       CASE WHEN sa.AnhPath IS NOT NULL AND sa.AnhPath NOT LIKE N'demo/%' THEN sa.AnhPath END
                   ) AS AnhBiaPath,
                   COALESCE(d.Slug, e.Slug, s.Slug) AS Slug,
                   COALESCE(dt.Ten, edt.Ten, st.Ten) AS TinhThanh,
                   td.TrangThaiDiem, td.CheckInId, td.GhiNhanLucUtc, td.YeuCauId, td.TrangThaiVe
            FROM dbo.DiemHanhTrinh p
            JOIN dbo.vw_TienDoDiemHanhTrinh td ON td.DiemHanhTrinhId = p.DiemHanhTrinhId
            LEFT JOIN dbo.DiSan d ON d.DiSanId=p.DiSanId
            LEFT JOIN dbo.TinhThanh dt ON dt.TinhThanhId=d.TinhThanhId
            LEFT JOIN dbo.TraiNghiem e ON e.TraiNghiemId=p.TraiNghiemId
            LEFT JOIN dbo.DiSan ed ON ed.DiSanId=e.DiSanId
            LEFT JOIN dbo.TinhThanh edt ON edt.TinhThanhId=ed.TinhThanhId
            LEFT JOIN dbo.DichVuDuLich s ON s.DichVuId=p.DichVuId
            LEFT JOIN dbo.TinhThanh st ON st.TinhThanhId=s.TinhThanhId
            OUTER APPLY (
                SELECT TOP (1) g.GiaVnd
                FROM dbo.GiaDichVuDuLich g
                WHERE g.DichVuId = p.DichVuId
                  AND g.NgayApDung <= CONVERT(date, DATEADD(MINUTE, 420, SYSUTCDATETIME()))
                ORDER BY g.NgayApDung DESC
            ) sg
            OUTER APPLY (
                SELECT TOP (1) a.AnhPath
                FROM dbo.DichVuHinhAnh a
                WHERE a.DichVuId = s.DichVuId AND a.HoatDong = 1
                ORDER BY a.ThuTu, a.AnhId
            ) sa
            WHERE p.HanhTrinhId=@Id ORDER BY p.NgayDuKien,p.ThuTu;
            """, ct, ("Id", id));
        var checkInIds = await db.HanhTrinhCheckIns.AsNoTracking()
            .Where(x => x.HanhTrinhId == id)
            .OrderBy(x => x.CheckInId).Select(x => x.CheckInId).ToListAsync(ct);
        await tx.CommitAsync(ct);
        return Ok(new { hanhTrinh = trip, diem = points, checkInIds });
    }

    [HttpPost]
    public async Task<IActionResult> Create(TripCreateInput input, CancellationToken ct)
    {
        TripPlanValidation.RequireValid(input.NgayBatDau, input.NgayKetThuc, input.Diem);
        if (input.Diem?.Any(p => p.DiemHanhTrinhId.HasValue) == true)
            throw ApiFault.Invalid("Không dùng lại mã điểm khi tạo hành trình mới.");
        string? plan = input.Diem is null ? null : TripPlanJson.Encode(input.Diem);

        // Đề xuất được nạp theo chủ tài khoản. Bản kế hoạch cũ vẫn đọc được.
        if (input.TinNhanAiId is long messageId)
        {
            var saved = await db.TinNhanAis.AsNoTracking()
                .Where(x => x.TinNhanAiid == messageId && x.NguoiDungId == user.Id && x.Vai == "ASSISTANT")
                .Select(x => x.DeXuatHanhTrinhJson).SingleOrDefaultAsync(ct);
            if (saved is null) throw ApiFault.Missing("Không tìm thấy đề xuất của bạn.");
            plan ??= saved;
        }

        await using var tx = await db.Database.BeginTransactionAsync(ct);
        if (plan is not null) await RequirePublicPoints(plan, ct);
        if (input.TinNhanAiId is long sourceId && input.Diem is null && StoredProposal.Read(plan) is {} proposal &&
            (await sql.QueryAsync("SELECT 1 AS ok FROM dbo.AiLuotHoi WHERE TinNhanAiId=@m",ct,("m",sourceId))).Count!=0)
        {
            var catalog = new Repositories.AiCatalog(sql, environment, config);
            var current = await catalog.Read(null,new AskInput("",null,null,null),ct);
            PythonAssistant.ValidatePlan(proposal.Diem,proposal.Schedule with {NgayKhoiHanh=input.NgayBatDau},
                current.ToDictionary(Repositories.AiCatalog.Key),null);
        }
        var result = (await sql.RunAsync("dbo.usp_TaoHanhTrinh", ct, ("NguoiDungId", user.Id),
            ("TieuDe", input.TieuDe.Trim()), ("NgayBatDau", input.NgayBatDau), ("NgayKetThuc", input.NgayKetThuc),
            ("MoTa", input.MoTa), ("TinNhanAIId", input.TinNhanAiId), ("KeHoachJson", plan))).Single();
        await tx.CommitAsync(ct);
        return CreatedAtAction(nameof(Detail), new { id = result["HanhTrinhId"] }, result);
    }

    [HttpPut("{id:long}")]
    public async Task<IActionResult> Edit(long id, TripEditInput input, CancellationToken ct)
    {
        TripPlanValidation.RequireValid(input.NgayBatDau, input.NgayKetThuc, input.Diem);
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var row = await LockTrip(id, input.PhienBan, ct);
        await RequireTransition(row, input.TrangThai, input.Diem?.Count, ct);
        if (row.AnhBiaPath != input.AnhBiaPath) MediaValidation.RequireOwner(user.Id, input.AnhBiaPath);
        if (row.VideoPath != input.VideoPath) MediaValidation.RequireOwner(user.Id, input.VideoPath);

        // Shrink only after moving or removing outlying stops; grow before placing new ones.
        // tr_HanhTrinh_Ngay moves retained stops by the change in start date in either case.
        var shrink = input.NgayKetThuc.DayNumber - input.NgayBatDau.DayNumber <
                     row.NgayKetThuc.DayNumber - row.NgayBatDau.DayNumber;
        string? plan = null;
        if (input.Diem is not null)
        {
            plan = await ResolvePlan(row, input.Diem, ct);
            await RequirePublicPoints(plan, ct);
            if (shrink) await ApplyPlan(id, row.NgayBatDau, plan, ct);
        }

        (row.TieuDe, row.MoTa, row.NgayBatDau, row.NgayKetThuc, row.TrangThai, row.AnhBiaPath, row.VideoPath) =
            (input.TieuDe.Trim(), input.MoTa, input.NgayBatDau, input.NgayKetThuc, input.TrangThai, input.AnhBiaPath, input.VideoPath);
        db.Entry(row).Property(x => x.TieuDe).IsModified = true;
        await db.SaveChangesAsync(ct);

        if (plan is not null && !shrink) await ApplyPlan(id, input.NgayBatDau, plan, ct);

        await tx.CommitAsync(ct);
        return Ok(new { row.HanhTrinhId, row.PhienBan });
    }

    private async Task RequirePublicPoints(string plan, CancellationToken ct)
    {
        var invalid = await sql.QueryAsync("""
            SELECT TOP (1) 1 AS Invalid
            FROM OPENJSON(@Plan,'$.diem') WITH (
                DiSanId int '$.diSanId', TraiNghiemId int '$.traiNghiemId',
                DichVuId int '$.dichVuId', DonViTinhGia varchar(16) '$.donViTinhGia'
            ) x
            LEFT JOIN dbo.vw_DiSanCongKhai d ON d.DiSanId=x.DiSanId
            LEFT JOIN dbo.vw_TraiNghiemCongKhai e ON e.TraiNghiemId=x.TraiNghiemId
            LEFT JOIN dbo.vw_DichVuDuLichCongKhai s ON s.DichVuId=x.DichVuId
            WHERE (x.DiSanId IS NOT NULL AND d.DiSanId IS NULL)
               OR (x.TraiNghiemId IS NOT NULL AND e.TraiNghiemId IS NULL)
               OR (x.DichVuId IS NOT NULL AND (s.DichVuId IS NULL OR (@Demo=0 AND s.LaDuLieuDemo=1)
                   OR (x.DonViTinhGia IS NOT NULL AND x.DonViTinhGia<>s.DonViTinh)));
            """, ct, ("Plan", plan), ("Demo", IncludeDemo));
        if (invalid.Count != 0)
            throw ApiFault.Invalid("Có điểm đến đã ẩn, không tồn tại hoặc sai đơn vị tính giá.");
    }
}