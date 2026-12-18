using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using DauChanDiSan.Api.Features.Trips.DTOs;

namespace DauChanDiSan.Api.Features.Trips;

public sealed partial class TripAssistantService
{
    private async Task<StoredProposal?> LoadPreviousProposalAsync(int userId, long chatId, CancellationToken ct)
    {
        var rows = await sql.QueryAsync("""
            SELECT TOP (1) DeXuatHanhTrinhJson FROM dbo.TinNhanAI
            WHERE NguoiDungId=@User AND HoiThoaiId=@Chat AND Vai='ASSISTANT' AND DeXuatHanhTrinhJson IS NOT NULL
            ORDER BY TinNhanAIId DESC;
            """, ct, ("User",userId), ("Chat",chatId));
        return rows.Count == 0 ? null : StoredProposal.Read((string?)rows[0]["DeXuatHanhTrinhJson"]);
    }

    private async Task<string> ReviseAsync(List<TripPoint> original, ProposalSchedule schedule, string words,
        List<TripPoint> output, List<AssistantReference> references, CancellationToken ct)
    {
        // In “giữ nguyên ngày đầu, thay khách sạn ngày 2”, day 1 is not the edit target.
        var verb = Regex.Match(words, @"\b(bo|xoa|loai bo|doi|thay)\b");
        if (!verb.Success) return "Mình hỗ trợ bỏ bữa ăn, bỏ chỗ nghỉ hoặc đổi chỗ nghỉ. Ví dụ: bỏ bữa trưa ngày 1.";
        var target = words[verb.Index..];
        var dayMatch = Regex.Match(target, @"\bngay (?:thu )?(\d+|dau|mot|hai|ba|bon|tu|nam)\b");
        if (!dayMatch.Success && Regex.Matches(words, @"\bngay\b").Count == 1 && !words.Contains(" giu "))
            dayMatch = Regex.Match(words, @"\bngay (?:thu )?(\d+|dau|mot|hai|ba|bon|tu|nam)\b");
        var day = dayMatch.Groups[1].Value switch {
            "dau" or "mot"=>1,"hai"=>2,"ba"=>3,"bon" or "tu"=>4,"nam"=>5,
            var n when int.TryParse(n,out var parsed)=>parsed,_=>0
        };
        var slot = Regex.Match(target, @"\b(sang|trua|toi|khach san|cho o|cho nghi|luu tru|homestay)\b").Value;
        if(day==0 || slot.Length==0) return "Bạn muốn sửa ngày nào? Ví dụ “bỏ bữa trưa ngày 1” hoặc “đổi khách sạn ngày 2”.";
        var meal = slot is "sang" or "trua" or "toi";
        var hour = slot switch {"sang"=>7,"trua"=>12,"toi"=>18,_=>17};
        var index=original.FindIndex(p=>p.Ngay==day && p.Gio?.Hour==hour && p.DichVuId.HasValue);
        if(index<0)return $"Lịch ngày {day} chưa có điểm phù hợp với yêu cầu này.";
        var revised=original.ToList();
        var old=revised[index];
        if (verb.Value is "bo" or "xoa" or "loai bo") revised.RemoveAt(index);
        else if (!meal && verb.Value is ("doi" or "thay"))
        {
            var area=await sql.QueryAsync("""
                SELECT TinhThanhId,KhuVuc FROM dbo.DichVuDuLich WHERE DichVuId=@Id;
                """,ct,("Id",old.DichVuId));
            if(area.Count==0)return "Chưa tìm được khu vực của chỗ nghỉ cũ.";
            // Mỗi suất ăn hoặc vé di sản trong đề xuất ban đầu mang số người của nhóm.
            var people=schedule.SoNguoi ?? original.FirstOrDefault(p=>p.DonViTinhGia is "NGUOI_BUA" or "NGUOI_LUOT")?.SoLuongTinhGia;
            if(people is null)return "Lịch cũ thiếu số người để tính số phòng. Hãy lập lại lịch với số người cụ thể.";
            var choices=await LoadServicesAsync((int)area[0]["TinhThanhId"]!, (string?)area[0]["KhuVuc"], ct);
            var hotel=choices.Where(x=>x.Id!=old.DichVuId && (x.Type is "KHACH_SAN" or "HOMESTAY") && x.Price.HasValue && x.Capacity is >0)
                .OrderBy(x=>x.Price*Math.Ceiling((decimal)people.Value/x.Capacity!.Value)).ThenBy(x=>x.Id).FirstOrDefault();
            if(hotel is null)return "Chưa có chỗ nghỉ khác cùng khu vực có đủ giá và sức chứa.";
            revised[index]=old with { DichVuId=hotel.Id, DonGiaVnd=hotel.Price,
                SoLuongTinhGia=(int)Math.Ceiling((decimal)people.Value/hotel.Capacity!.Value),DonViTinhGia="PHONG_DEM",GhiChu=hotel.DisplayName };
        }
        else return "Mình hỗ trợ bỏ một bữa ăn, bỏ chỗ nghỉ hoặc đổi chỗ nghỉ theo ngày. Hãy chọn một thao tác.";
        if(revised.Count==0)return "Thao tác này sẽ xóa điểm cuối cùng. Hãy giữ ít nhất một điểm để lưu lịch.";
        var catalog=await sql.QueryAsync("""
            SELECT v.LoaiNguon,v.NguonId,v.TieuDe,v.UrlNguon FROM dbo.vw_NguCanhTroLy v
            JOIN OPENJSON(@Points) WITH (Loai varchar(16) '$.Loai', Id int '$.Id') p
              ON v.LoaiNguon=p.Loai AND v.NguonId=p.Id
            WHERE @Demo=1 OR v.LaDuLieuDemo=0;
            """,ct,("Demo",environment.IsDevelopment()),("Points",JsonSerializer.Serialize(revised.Select(Key).Distinct().Select(k=>new{k.Loai,k.Id}))));
        var names=catalog.ToDictionary(x=>((string)x["LoaiNguon"]!, (int)x["NguonId"]!));
        if(revised.Any(p=>!names.ContainsKey(Key(p))))return "Một điểm trong lịch cũ đã ngừng công khai. Hãy lập lịch mới.";
        var answer=new StringBuilder($"Đã chỉnh ngày {day}.\n");
        foreach(var p in revised.OrderBy(p=>p.Ngay).ThenBy(p=>p.ThuTu))
        {
            var k=Key(p);
            var entry=names[k];
            answer.AppendLine($"Ngày {p.Ngay} · {p.Gio?.ToString("HH:mm")} · {entry["TieuDe"]}");
            references.Add(new AssistantReference(k.Loai,k.Id,(string?)entry["TieuDe"],(string?)entry["UrlNguon"]));
        }
        output.AddRange(revised);
        var total=revised.Sum(p=>(p.DonGiaVnd??0)*(p.SoLuongTinhGia??0));
        return answer.Append($"Tạm tính các điểm có giá: {Money(total)}. Chưa gồm di chuyển.").ToString();
    }

    private static (string Loai,int Id) Key(TripPoint p) => p.DiSanId is int d ? ("DI_SAN",d)
        : p.TraiNghiemId is int e ? ("TRAI_NGHIEM",e) : ("DICH_VU",p.DichVuId!.Value);
}
