using System.ComponentModel.DataAnnotations;
using DauChanDiSan.Api.Shared;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace DauChanDiSan.Api.Features.Accounts;

[ApiController, Route("api/cong-dong"), ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class CommunityController(SqlProcedures sql, CurrentUser user) : ControllerBase
{
    [HttpGet("xep-hang")]
    public async Task<IActionResult> Ranking(CancellationToken ct, string loai = "TONG_THE", string ky = "TAT_CA")
    {
        if (loai is not ("TONG_THE" or "KHAM_PHA" or "KIEN_THUC" or "DONG_GOP"))
            throw ApiFault.Invalid("Nhóm xếp hạng không hợp lệ.");
        var now = DateTime.UtcNow;
        var today = now.AddHours(7).Date;
        var start = ky switch
        {
            "TUAN" => today.AddDays(-((int)today.DayOfWeek + 6) % 7).AddHours(-7),
            "THANG" => today.AddDays(1 - today.Day).AddHours(-7),
            "TAT_CA" => (DateTime?)null,
            _ => throw ApiFault.Invalid("Kỳ xếp hạng không hợp lệ.")
        };
        var viewer = user.OptionalId;
        var rows = await sql.QueryAsync("""
            WITH Totals AS (
                SELECT p.NguoiDungId, SUM(p.Diem) Diem, COUNT(CASE WHEN p.Loai='KIEN_THUC' THEN 1 END) SoBai,
                    COUNT(CASE WHEN p.Loai='CHECK_IN' THEN 1 END) SoDiSan, COUNT(CASE WHEN p.Loai='DONG_GOP' THEN 1 END) SoDongGop,
                    COUNT(CASE WHEN p.Loai='TRAI_NGHIEM' THEN 1 END) SoTraiNghiem
                FROM dbo.vw_SoDiem p WHERE p.ThuHoiLucUtc IS NULL AND (@Start IS NULL OR p.LucUtc>=@Start) AND p.LucUtc<=@Now
                GROUP BY p.NguoiDungId
            ), Rankings AS (
                SELECT t.*,n.HoTen,n.AnhDaiDienPath,v.GiaTri,DENSE_RANK() OVER(ORDER BY v.GiaTri DESC) Hang,
                    ROW_NUMBER() OVER(ORDER BY v.GiaTri DESC,t.NguoiDungId) Stt,
                    LAG(v.GiaTri) OVER(ORDER BY v.GiaTri DESC,t.NguoiDungId) Truoc
                FROM Totals t JOIN dbo.NguoiDung n ON n.NguoiDungId=t.NguoiDungId AND n.HoatDong=1
                CROSS APPLY (VALUES(CASE @Group WHEN 'KHAM_PHA' THEN t.SoDiSan WHEN 'KIEN_THUC' THEN t.SoBai
                    WHEN 'DONG_GOP' THEN t.SoDongGop ELSE t.Diem END)) v(GiaTri) WHERE v.GiaTri>0
            ), Gaps AS (
                SELECT *,NULLIF(MAX(Truoc) OVER(PARTITION BY GiaTri)-GiaTri,0) ConThieu FROM Rankings
            ) SELECT * FROM Gaps WHERE Stt<=50 OR NguoiDungId=@User ORDER BY Stt;
            """, ct, ("Start", start), ("Now", now), ("Group", loai), ("User", viewer));
        var me = rows.Find(r => (int)r["NguoiDungId"]! == viewer);
        // The optional preview must never enter top, the viewer's position, or the points ledger.
        List<Dictionary<string, object?>> mau = [];
        if (rows.Count == 0)
            mau = await sql.QueryAsync("""
                IF OBJECT_ID(N'dbo.XepHangMau', N'U') IS NOT NULL
                BEGIN
                    SELECT TOP (50) x.NguoiDungId,n.HoTen,n.AnhDaiDienPath,x.Diem,x.SoDiSan,x.SoBai,x.SoDongGop,x.SoTraiNghiem,
                        v.GiaTri,DENSE_RANK() OVER(ORDER BY v.GiaTri DESC) Hang
                    FROM dbo.XepHangMau x JOIN dbo.NguoiDung n ON n.NguoiDungId=x.NguoiDungId
                    CROSS APPLY (VALUES(CASE @Group WHEN 'KHAM_PHA' THEN x.SoDiSan WHEN 'KIEN_THUC' THEN x.SoBai
                        WHEN 'DONG_GOP' THEN x.SoDongGop ELSE x.Diem END)) v(GiaTri)
                    WHERE x.Ky=@Period AND n.HoatDong=1 AND n.FirebaseUid LIKE N'demo-khach-%' AND v.GiaTri>0
                    ORDER BY v.GiaTri DESC,x.NguoiDungId;
                END
                """, ct, ("Group", loai), ("Period", ky));
        return Ok(new { top = rows.Take(50), toi = me, conThieu = me?["ConThieu"], mau });
    }

    [HttpGet]
    public async Task<IActionResult> Overview(CancellationToken ct)
    {
        var id = user.OptionalId;
        var challenges = await sql.QueryAsync("""
            SELECT t.*, ISNULL(p.SoDaDat,0) SoDaDat,p.HoanThanhLucUtc,COALESCE(d.Slug,e.Slug) Slug,
                COALESCE(d.Ten,e.Ten,c.Ten,l.Ten) TenDiaDiem,
                CAST(IIF(t.HoatDong=1 AND (t.KetThucUtc IS NULL OR t.KetThucUtc>SYSUTCDATETIME()),1,0) AS bit) DangMo,
                CAST(IIF(r.NguonId IS NULL,0,1) AS bit) DaThuHoi
            FROM dbo.ThuThach t LEFT JOIN dbo.vw_TienDoThuThach p ON p.ThuThachId=t.ThuThachId AND p.NguoiDungId=@User
            LEFT JOIN dbo.ThuHoiDiem r ON r.NguoiDungId=@User AND r.Loai='THU_THACH' AND r.NguonId=t.ThuThachId
            LEFT JOIN dbo.vw_DiSanCongKhai d ON d.DiSanId=t.DiSanId
            LEFT JOIN dbo.vw_TraiNghiemCongKhai e ON e.TraiNghiemId=t.TraiNghiemId
            LEFT JOIN dbo.TinhThanh c ON c.TinhThanhId=t.TinhThanhId LEFT JOIN dbo.LoaiDiSan l ON l.LoaiDiSanId=t.LoaiDiSanId
            WHERE (t.HoatDong=1 AND t.BatDauUtc<=SYSUTCDATETIME() AND (t.KetThucUtc IS NULL OR t.KetThucUtc>SYSUTCDATETIME())
                AND (t.DiSanId IS NULL OR d.DiSanId IS NOT NULL) AND (t.TraiNghiemId IS NULL OR e.TraiNghiemId IS NOT NULL))
                OR p.HoanThanhLucUtc IS NOT NULL ORDER BY t.ThuThachId;
            """, ct, ("User", id));
        var result = new Dictionary<string, object?> { ["ThuThach"] = challenges, ["Hang"] = null, ["HanhTrinh"] = null,
            ["Diem"] = 0, ["SoTinh"] = 0, ["SoHuyHieu"] = 0, ["SoHoanThanh"] = 0, ["SoDongGop"] = 0 };
        List<Dictionary<string,object?>> evidence = [];
        if (id.HasValue)
        {
            evidence = await sql.QueryAsync("""
                SELECT DISTINCT m.Loai, m.DoiTuongId FROM dbo.vw_MinhChung m WHERE m.NguoiDungId=@User AND m.ThuHoiLucUtc IS NULL;
                """, ct, ("User", id));
            var stats = (await sql.QueryAsync("""
                SELECT (SELECT COUNT(*) FROM dbo.HuyHieuNguoiDung WHERE NguoiDungId=@User) HuyHieu,
                    (SELECT COUNT(*) FROM dbo.TienDoNhiemVu WHERE NguoiDungId=@User AND HoanThanhLucUtc IS NOT NULL) HoanThanh,
                    (SELECT COUNT(*) FROM dbo.vw_SoDiem WHERE NguoiDungId=@User AND Loai='TINH_THANH' AND ThuHoiLucUtc IS NULL) SoTinh,
                    x.Hang,ISNULL(x.Diem,0) Diem FROM (VALUES(@User)) u(Id) LEFT JOIN dbo.vw_XepHangDiSan x ON x.NguoiDungId=u.Id;
                """, ct, ("User", id))).Single();
            result["Hang"] = stats["Hang"]; result["Diem"] = stats["Diem"]; result["SoTinh"] = stats["SoTinh"];
            var earned = challenges.Where(c => c["HoanThanhLucUtc"] is not null).ToList();
            result["SoHuyHieu"] = (int)stats["HuyHieu"]! + earned.Count(c => c["TenHuyHieu"] is not null);
            result["SoHoanThanh"] = (int)stats["HoanThanh"]! + earned.Count;
            result["SoDongGop"] = evidence.Count(e => (string)e["Loai"]! == "DONG_GOP");
            result["TinMoi"] = await sql.QueryAsync("""
                SELECT TOP 5 Loai,LyDo,Diem,LucUtc FROM dbo.vw_SoDiem WHERE NguoiDungId=@User
                  AND Loai IN ('DONG_GOP','TRAI_NGHIEM') AND ThuHoiLucUtc IS NULL
                  AND LucUtc>=DATEADD(DAY,-14,SYSUTCDATETIME())
                ORDER BY LucUtc DESC,NguonId DESC;
                """, ct, ("User", id));
            var trip = await sql.QueryAsync("""
                WITH Chosen AS (SELECT TOP 1 HanhTrinhId,TieuDe FROM dbo.HanhTrinh WHERE NguoiDungId=@User
                    AND TrangThai IN ('DANG_DI','LEN_KE_HOACH') ORDER BY IIF(TrangThai='DANG_DI',0,1),NgayBatDau DESC,HanhTrinhId DESC)
                SELECT h.*,p.DiSanId,p.TraiNghiemId,d.TinhThanhId,d.LoaiDiSanId,
                    CAST(IIF(d.Slug='my-home-demo-thanh-khe' OR e.Slug LIKE 'demo-hoi-an-%'
                        OR e.Ten LIKE N'[[]DEMO]%',1,0) AS bit) LaMau FROM Chosen h
                LEFT JOIN dbo.DiemHanhTrinh p ON h.HanhTrinhId=p.HanhTrinhId
                LEFT JOIN dbo.TraiNghiem e ON e.TraiNghiemId=p.TraiNghiemId LEFT JOIN dbo.DiSan d ON d.DiSanId=COALESCE(p.DiSanId,e.DiSanId);
                """, ct, ("User", id));
            IEnumerable<int> Ids(string column) => trip.Where(p => p["LaMau"] is false).Select(p => p[column]).OfType<int>().Distinct();
            result["DiemDen"] = trip.Select(p => new { diSanId = p["DiSanId"], traiNghiemId = p["TraiNghiemId"],
                tinhThanhId = p["TinhThanhId"], loaiDiSanId = p["LoaiDiSanId"], laMau = p["LaMau"] });
            if (trip.Count > 0) result["HanhTrinh"] = new { hanhTrinhId = trip[0]["HanhTrinhId"], tieuDe = trip[0]["TieuDe"],
                diSanIds = Ids("DiSanId"), traiNghiemIds = Ids("TraiNghiemId"), tinhThanhIds = Ids("TinhThanhId"), loaiDiSanIds = Ids("LoaiDiSanId") };
        }
        foreach (var (kind, list, count) in new[] { ("CHECK_IN","DaCheckIn","SoDiSan"), ("KIEN_THUC","DaHoc","SoBai"), ("TRAI_NGHIEM","DaThamGia","SoTraiNghiem") })
        {
            var keys = evidence.Where(e => (string)e["Loai"]! == kind).Select(e => e["DoiTuongId"]).ToArray();
            result[list] = keys; result[count] = keys.Length;
        }
        return Ok(result);
    }

    [HttpGet("lich-su"), Authorize(Policy = Roles.Account)]
    public async Task<IActionResult> History(CancellationToken ct, [Range(1, 100000)] int trang = 1)
    {
        const int size = 15;
        var rows = await sql.QueryAsync("""
            SELECT Loai,NguonId,LyDo,Diem,LucUtc,ThuHoiLucUtc,LyDoThuHoi,COUNT(*) OVER() Tong FROM dbo.vw_SoDiem
            WHERE NguoiDungId=@User ORDER BY LucUtc DESC,Loai,NguonId OFFSET @Skip ROWS FETCH NEXT @Size ROWS ONLY;
            """, ct, ("User", user.Id), ("Skip", (trang - 1) * size), ("Size", size));
        return Ok(new { muc = rows, tong = rows.FirstOrDefault()?["Tong"] ?? 0, kichThuoc = size, trang });
    }

    [HttpGet("hanh-trinh/{id:long}"), Authorize(Policy = Roles.Account)]
    public Task<IActionResult> Trip(long id, CancellationToken ct) => Achievements(id, null, ct);

    [HttpGet("check-in/{id:long}"), Authorize(Policy = Roles.Account)]
    public Task<IActionResult> Stamp(long id, CancellationToken ct) => Achievements(null, id, ct);

    private async Task<IActionResult> Achievements(long? trip, long? stamp, CancellationToken ct)
    {
        var args = new (string,object?)[] { ("User", user.Id), ("Trip", trip), ("Stamp", stamp) };
        var sources = await sql.QueryAsync("""
            IF (@Trip IS NOT NULL AND EXISTS (SELECT 1 FROM dbo.HanhTrinh WHERE NguoiDungId=@User AND HanhTrinhId=@Trip))
                OR (@Stamp IS NOT NULL AND EXISTS (SELECT 1 FROM dbo.CheckInDiSan WHERE NguoiDungId=@User AND CheckInId=@Stamp))
            BEGIN
                SELECT 'OWNER' Loai,CAST(0 AS bigint) Id
                UNION ALL SELECT 'CHECK_IN',k.CheckInId FROM dbo.CheckInDiSan k LEFT JOIN dbo.HanhTrinhCheckIn h ON h.CheckInId=k.CheckInId
                    WHERE k.NguoiDungId=@User AND (k.CheckInId=@Stamp OR h.HanhTrinhId=@Trip)
                UNION ALL SELECT 'TRAI_NGHIEM',v.YeuCauId FROM dbo.vw_TienDoDiemHanhTrinh v
                    WHERE v.HanhTrinhId=@Trip AND v.TrangThaiVe='DA_THAM_GIA';
            END ELSE SELECT 'OWNER' Loai,0 Id WHERE 1=0;
            """, ct, args);
        if (sources.Count == 0) throw ApiFault.Missing("Không tìm thấy hành trình hoặc check-in của bạn.");
        var keys = sources.Select(s => ((string)s["Loai"]!, (long)s["Id"]!)).ToHashSet();
        bool Linked(Dictionary<string,object?> row) => keys.Contains(((string)row["LoaiMinhChung"]!, (long)row["MinhChungId"]!));
        var points = (await sql.QueryAsync("""
            SELECT LoaiMinhChung,MinhChungId,LyDo,Diem FROM dbo.vw_SoDiem WHERE NguoiDungId=@User AND ThuHoiLucUtc IS NULL;
            """, ct, ("User", user.Id))).Where(Linked).ToList();
        var awards = (await sql.QueryAsync("""
            SELECT CASE WHEN t.Loai IN ('TINH_THANH','NHAT_KY') THEN 'CHECK_IN' ELSE t.Loai END LoaiMinhChung,p.MinhChungId,
                   t.Ten,t.TenHuyHieu,IIF(r.NguonId IS NULL,t.DiemThuong,0) DiemThuong
            FROM dbo.vw_TienDoThuThach p JOIN dbo.ThuThach t ON t.ThuThachId=p.ThuThachId
            LEFT JOIN dbo.ThuHoiDiem r ON r.NguoiDungId=p.NguoiDungId AND r.Loai='THU_THACH' AND r.NguonId=p.ThuThachId
            WHERE p.NguoiDungId=@User AND p.HoanThanhLucUtc IS NOT NULL;
            """, ct, ("User", user.Id))).Where(Linked);
        return Ok(new { diem = points.Sum(r => (int)r["Diem"]!), chiTiet = points, thanhTich = awards,
            soCheckIn = keys.Count(k => k.Item1 == "CHECK_IN"), soTraiNghiem = keys.Count(k => k.Item1 == "TRAI_NGHIEM") });
    }
}
