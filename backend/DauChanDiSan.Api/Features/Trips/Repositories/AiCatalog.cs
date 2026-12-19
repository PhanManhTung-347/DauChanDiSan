using System.Text.Json;
using DauChanDiSan.Api.Features.Trips.DTOs;
using DauChanDiSan.Api.Shared;

namespace DauChanDiSan.Api.Features.Trips.Repositories;

using Row = Dictionary<string, object?>;

// A request-scoped projection, never a cross-account cache. SQL supplies every name, price and URL.
public sealed class AiCatalog(SqlProcedures sql, IWebHostEnvironment environment, IConfiguration? config = null)
{
    private bool IncludeDemo => CatalogVisibility.IncludeDemo(environment, config);
    public static string Key(Row item) => $"{item["kind"]}:{item["id"]}";
    public static string Key(TripPoint p) => p.DiSanId != null ? $"place:{p.DiSanId}" :
        p.TraiNghiemId != null ? $"activity:{p.TraiNghiemId}" : $"service:{p.DichVuId}";

    public async Task<(bool Enabled, List<string> Interests)> Preferences(int userId, bool requested, CancellationToken ct)
    {
        if (!requested) return (false, []);
        var rows = await sql.QueryAsync("""
            SELECT c.Ten FROM dbo.NguoiDung u
            LEFT JOIN dbo.SoThichNguoiDung s ON u.NguoiDungId=s.NguoiDungId AND s.MucDo>0
            LEFT JOIN dbo.ChuDe c ON s.ChuDeId=c.ChuDeId
            WHERE u.NguoiDungId=@u AND u.ChoPhepCaNhanHoa=1 AND u.HoatDong=1
            """,ct,("u",userId));
        return (rows.Count>0, rows.Select(r=>r["Ten"]).OfType<string>().ToList());
    }

    public async Task<List<Row>> Read(int? userId, AskInput input, CancellationToken ct)
    {
        Task<List<Row>> Query(string statement) => sql.QueryAsync(statement,ct,("u",userId ?? -1),("demo",IncludeDemo));
        var rows = await Query("""
            SELECT 'province' kind,TinhThanhId id,Ten name,TinhThanhId provinceId,Ten province FROM dbo.TinhThanh WHERE HoatDong=1 ORDER BY TinhThanhId
            """);
        var places = await Query("""
            SELECT 'place' kind,d.DiSanId id,d.Ten name,d.TinhThanhId provinceId,d.TinhThanh province,
                d.Ten area,d.TomTat description,LEFT(d.NoiDung,12000) content,d.DiaChi address,d.LoaiDiSan type,
                d.GiaVeThamKhao price,d.ViDo lat,d.KinhDo lng,d.ThoiLuongPhut duration,d.AnhBiaPath image,
                CONCAT('/di-san/',d.Slug) url,
                CAST(IIF(EXISTS(SELECT 1 FROM dbo.DiSanYeuThich f WHERE f.NguoiDungId=@u AND f.DiSanId=d.DiSanId),1,0) AS bit) favorite,
                CAST(IIF(EXISTS(SELECT 1 FROM dbo.CheckInDiSan c WHERE c.NguoiDungId=@u AND c.DiSanId=d.DiSanId),1,0) AS bit) visited
            FROM dbo.vw_DiSanCongKhai d
            WHERE NOT EXISTS(SELECT 1 FROM dbo.AiNguonAn a WHERE a.Loai='DI_SAN' AND a.NguonId=d.DiSanId)
            ORDER BY d.DiSanId
            """);
        var hours = await Query("""
            SELECT DiSanId parentId,ThuTrongTuan [day],CONVERT(char(5),GioMo,108) [open],CONVERT(char(5),GioDong,108) [close]
            FROM dbo.GioThamQuan ORDER BY ThuTrongTuan,GioMo
            """);
        var publicIds = places.Select(x=>x["id"]).ToHashSet();
        foreach (var p in places) p["hours"] = hours.Where(h=>Equals(h["parentId"],p["id"])).ToArray();
        rows.AddRange(places);
        rows.AddRange((await Query("""
            SELECT 'material' kind,t.TuLieuId id,t.DiSanId placeId,t.TieuDe name,t.TrichYeu content,t.TrichYeu description,
                t.Nguon source,t.UrlNguon url,d.TinhThanhId provinceId,d.TinhThanh province,d.Ten area,d.AnhBiaPath image
            FROM dbo.TuLieuDiSan t JOIN dbo.vw_DiSanCongKhai d ON d.DiSanId=t.DiSanId
            WHERE t.CongKhai=1 AND t.DuyetLucUtc IS NOT NULL AND t.NguoiDuyetId IS NOT NULL
              AND NOT EXISTS(SELECT 1 FROM dbo.AiNguonAn a WHERE a.Loai='TU_LIEU' AND a.NguonId=t.TuLieuId)
            ORDER BY t.TuLieuId
            """)).Where(r=>publicIds.Contains(r["placeId"])));
        var activities = await Query("""
            SELECT 'activity' kind,e.TraiNghiemId id,e.DiSanId placeId,e.Ten name,e.MoTa description,d.Ten area,
                e.ThoiLuongPhut duration,e.GiaMoiNguoi price,e.AnhBiaPath image,CONCAT('/trai-nghiem/',e.Slug) url,
                d.TinhThanhId provinceId,d.TinhThanh province,d.ViDo lat,d.KinhDo lng,
                CAST(IIF(EXISTS(SELECT 1 FROM dbo.TraiNghiemYeuThich f WHERE f.NguoiDungId=@u AND f.TraiNghiemId=e.TraiNghiemId),1,0) AS bit) favorite
            FROM dbo.vw_TraiNghiemCongKhai e JOIN dbo.vw_DiSanCongKhai d ON d.DiSanId=e.DiSanId ORDER BY e.TraiNghiemId
            """);
        var slots = await Query("""
            SELECT TraiNghiemId parentId,CONVERT(char(10),DATEADD(hour,7,BatDauUtc),23) [date],
                CONVERT(char(5),DATEADD(hour,7,BatDauUtc),108) [start], CONVERT(char(5),DATEADD(hour,7,KetThucUtc),108) [end],SoChoCon remaining
            FROM dbo.vw_LichTraiNghiem WHERE TrangThai='MO' AND BatDauUtc>SYSUTCDATETIME()
            ORDER BY BatDauUtc
            """);
        foreach (var e in activities.Where(r=>publicIds.Contains(r["placeId"])))
        {
            e["slots"] = slots.Where(s=>Equals(s["parentId"],e["id"])).ToArray();
            rows.Add(e);
        }
        rows.AddRange(await Query("""
            SELECT 'service' kind,s.DichVuId id,s.Ten name,s.TinhThanhId provinceId,s.TinhThanh province,s.KhuVuc area,
                s.MoTa description,s.DiaChi address,s.Loai type,s.SucChuaPhong capacity,g.GiaVnd price,s.DonViTinh unit,
                s.ViDo lat,s.KinhDo lng,s.LaDuLieuDemo demo,m.AnhPath image,CONCAT('/luu-tru-an-uong/',s.Slug) url,
                CAST(IIF(EXISTS(SELECT 1 FROM dbo.DichVuYeuThich f WHERE f.NguoiDungId=@u AND f.DichVuId=s.DichVuId),1,0) AS bit) favorite
            FROM dbo.vw_DichVuDuLichCongKhai s
            OUTER APPLY(SELECT TOP 1 GiaVnd FROM dbo.GiaDichVuDuLich WHERE DichVuId=s.DichVuId
                AND NgayApDung<=CONVERT(date,DATEADD(hour,7,SYSUTCDATETIME())) ORDER BY NgayApDung DESC) g
            OUTER APPLY(SELECT TOP 1 AnhPath FROM dbo.DichVuHinhAnh WHERE DichVuId=s.DichVuId AND HoatDong=1 ORDER BY ThuTu,AnhId) m
            WHERE @demo=1 OR s.LaDuLieuDemo=0 ORDER BY s.DichVuId
            """));
        rows.AddRange(await Query("""
            SELECT 'faq' kind,FaqId id,CauHoi name,TraLoi description,UrlNguon url FROM dbo.AiFAQ WHERE HoatDong=1 ORDER BY FaqId
            """));
        rows.AddRange((await Query("""
            SELECT 'mission' kind,n.NhiemVuId id,n.Ten name,n.MoTa description,n.DiSanId placeId,'/nhiem-vu' url
            FROM dbo.NhiemVu n WHERE n.CongKhai=1 AND (n.BatDauUtc IS NULL OR n.BatDauUtc<=SYSUTCDATETIME())
            AND (n.KetThucUtc IS NULL OR n.KetThucUtc>SYSUTCDATETIME())
            AND NOT EXISTS(SELECT 1 FROM dbo.TienDoNhiemVu t WHERE t.NguoiDungId=@u AND t.NhiemVuId=n.NhiemVuId AND t.HoanThanhLucUtc IS NOT NULL)
            UNION ALL
            SELECT 'challenge',h.ThuThachId,h.Ten,h.MoTa,h.DiSanId,'/nhiem-vu'
            FROM dbo.ThuThach h WHERE h.HoatDong=1 AND (h.BatDauUtc IS NULL OR h.BatDauUtc<=SYSUTCDATETIME())
            AND (h.KetThucUtc IS NULL OR h.KetThucUtc>SYSUTCDATETIME())
            AND NOT EXISTS(SELECT 1 FROM dbo.TamDungThuThach t WHERE h.ThuThachId=t.ThuThachId AND t.TuUtc<=SYSUTCDATETIME() AND (t.DenUtc IS NULL OR t.DenUtc>SYSUTCDATETIME()))
            """)).Where(r=>r["placeId"] is null || publicIds.Contains(r["placeId"])));
        if (userId != null)
            rows.AddRange((await Query("""
                SELECT 'trip' kind,t.HanhTrinhId id,N'Hành trình đang đi' name,CONCAT(N'Điểm tiếp theo: ',p.Ten) description,
                    p.DiSanId placeId,'/hanh-trinh' url
                FROM dbo.HanhTrinh t CROSS APPLY (SELECT TOP 1 d.Ten,d.DiSanId FROM dbo.DiemHanhTrinh s
                    JOIN dbo.vw_DiSanCongKhai d ON d.DiSanId=s.DiSanId WHERE s.HanhTrinhId=t.HanhTrinhId AND s.TrangThaiDiem='CHUA_DEN'
                    ORDER BY s.NgayDuKien,s.ThuTu) p WHERE t.NguoiDungId=@u AND t.TrangThai='DANG_DI'
                """)).Where(r=>publicIds.Contains(r["placeId"])));
        foreach (var row in rows)
        {
            if (row.GetValueOrDefault("url") is string url && !(url.StartsWith('/') && !url.StartsWith("//") && !url.Contains('\\'))
                && !(Uri.TryCreate(url,UriKind.Absolute,out var uri) && uri.Scheme is "http" or "https")) row["url"] = null;
            if (input.ViDo is double lat && input.KinhDo is double lng && row.GetValueOrDefault("lat") is {} y && row.GetValueOrDefault("lng") is {} x)
            {
                const double rad = Math.PI/180;
                var other = Convert.ToDouble(y);
                var a = Math.Pow(Math.Sin((lat-other)*rad/2),2) + Math.Cos(lat*rad)*Math.Cos(other*rad)*Math.Pow(Math.Sin((lng-Convert.ToDouble(x))*rad/2),2);
                row["distanceKm"] = Math.Round(12742*Math.Asin(Math.Sqrt(Math.Clamp(a,0,1))),1);
            }
        }
        return rows;
    }
}
