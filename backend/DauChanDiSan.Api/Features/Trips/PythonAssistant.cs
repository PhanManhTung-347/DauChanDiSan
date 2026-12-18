using System.Diagnostics;
using System.Text.Json;
using System.Text.Json.Nodes;
using DauChanDiSan.Api.Features.Trips.DTOs;
using DauChanDiSan.Api.Features.Trips.Repositories;
using DauChanDiSan.Api.Shared;
using DauChanDiSan.Api.Validation;

namespace DauChanDiSan.Api.Features.Trips;

using Row = Dictionary<string,object?>;

public sealed class PythonAssistant(HttpClient http, AiCatalog catalog, ConversationRepository conversations,
    SqlProcedures sql, IConfiguration config, ILogger<PythonAssistant> logger)
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    private static readonly SemaphoreSlim Workers = new(8);
    public bool Enabled => config.GetValue<bool>("LocalAI:UseService");
    private static DateOnly Today => DateOnly.FromDateTime(DateTime.UtcNow.AddHours(7));
    private sealed record Understanding(string Intent, JsonObject Context, string? Clarify);
    private sealed record Answer([property:System.Text.Json.Serialization.JsonPropertyName("answer")] string AnswerText, string[] Keys, List<TripPoint> Points, JsonObject Context,
        string[] Warnings, string[] Suggestions, JsonObject? Costs, string Status, string? Intent);
    private static ApiFault Invalid() => new(502,"Kết quả trợ lý chưa hợp lệ. Đề xuất cũ vẫn được giữ nguyên.");
    private static ApiFault Conflict() => new(409,"Hội thoại hoặc dữ liệu vừa thay đổi. Hãy tải lại và thử lại.");
    private static string? SourceType(string kind) => kind switch
    {
        "place"=>"DI_SAN", "service"=>"DICH_VU", "activity"=>"TRAI_NGHIEM", "material"=>"TU_LIEU", _=>null
    };

    public async Task<string?> Model(CancellationToken ct)
    {
        try
        {
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
            timeout.CancelAfter(TimeSpan.FromSeconds(2));
            var state = await http.GetFromJsonAsync<JsonObject>("health/ready",timeout.Token);
            return state?["ready"]?.GetValue<bool>() == true ? state["model"]?.GetValue<string>() : null;
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or JsonException) { return null; }
    }

    private async Task<T> Post<T>(string route, object body, CancellationToken ct) where T:class
    {
        using var response = await http.PostAsJsonAsync(route,body,Json,ct);
        response.EnsureSuccessStatusCode();
        return await response.Content.ReadFromJsonAsync<T>(Json,ct) ?? throw Invalid();
    }

    private Task<Understanding> Understand(AskInput input, JsonObject context, List<Row> rows, DateOnly today, CancellationToken ct) =>
        Post<Understanding>("v1/understand",new {
            question = (input.CauHoi+" "+input.TuKhoa).Trim(), context, today,
            catalog=rows.Where(r=>r["kind"] is "place" or "activity" or "province" or "service")
                .Select(r=>new {id=r["id"],kind=r["kind"],name=r["name"],provinceId=r["provinceId"],province=r["province"],area=r.GetValueOrDefault("area")}),
            options=new {days=input.SoNgay,departure=input.NgayKhoiHanh,provinceId=input.TinhThanhId,placeId=input.DiSanId}
        },ct);

    public async Task<string> Intent(AskInput input,CancellationToken ct)
    {
        try { return (await Understand(input,new(),await catalog.Read(null,input,ct),Today,ct)).Intent; }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or JsonException)
        { throw new ApiFault(503,"Dịch vụ Python chưa sẵn sàng."); }
    }

    private async Task<AssistantResponse?> Replay(int userId, long id, Guid key, CancellationToken ct)
    {
        var rows = await sql.QueryAsync("""
            SELECT t.TinNhanAIId,t.NoiDung,t.DeXuatHanhTrinhJson,a.BoSung FROM dbo.AiLuotHoi a
            JOIN dbo.TinNhanAI t ON t.TinNhanAIId=a.TinNhanAiId AND t.HoiThoaiId=a.HoiThoaiId
            WHERE t.NguoiDungId=@u AND t.HoiThoaiId=@id AND a.MaYeuCau=@key
            """,ct,("u",userId),("id",id),("key",key));
        if (rows.Count==0) return null;
        var r = rows.Single();
        var message = (long)r["TinNhanAIId"]!;
        var refs = await sql.QueryAsync("""
            SELECT CASE WHEN DiSanId IS NOT NULL THEN 'DI_SAN' WHEN TraiNghiemId IS NOT NULL THEN 'TRAI_NGHIEM'
              WHEN DichVuId IS NOT NULL THEN 'DICH_VU' ELSE 'TU_LIEU' END Loai,COALESCE(DiSanId,TraiNghiemId,DichVuId,TuLieuId) Id,
              TieuDeKhiTrich,UrlKhiTrich FROM dbo.NguonTraLoiAI WHERE TinNhanAIId=@m AND NguoiDungId=@u ORDER BY ThuTu
            """,ct,("u",userId),("m",message));
        var plan = StoredProposal.Read((string?)r["DeXuatHanhTrinhJson"]);
        return new(message,(string)r["NoiDung"]!,refs.Select(s=>new AssistantReference((string)s["Loai"]!,(int)s["Id"]!,
            (string?)s["TieuDeKhiTrich"],(string?)s["UrlKhiTrich"])).ToList(),plan?.Diem??[],plan?.NgayKhoiHanh,plan?.SoNgay??1,
            JsonNode.Parse((string)r["BoSung"]!)!.AsObject(),plan?.SoNguoi,plan?.NganSachVnd);
    }

    public async Task<AssistantResponse> AskAsync(int userId, long id, AskInput input, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(input.CauHoi) || input.ViDo.HasValue!=input.KinhDo.HasValue)
            throw ApiFault.Invalid("Kiểm tra câu hỏi và quyền vị trí.");
        var timer = Stopwatch.StartNew();
        var history = await conversations.HistoryAsync(userId,id,ct);
        var last = history.FirstOrDefault()?.TinNhanAiId;
        var key = input.MaYeuCau ?? Guid.NewGuid();
        if (input.MaYeuCau!=null && await Replay(userId,id,key,ct) is {} replay) return replay;
        if (input.TinNhanTruocId!=null && input.TinNhanTruocId!=(last??0)) throw Conflict();
        if (!await Workers.WaitAsync(TimeSpan.FromSeconds(1),ct)) throw new ApiFault(429,"Trợ lý đang bận. Bạn thử lại sau nhé.");
        try
        {
            var state = await sql.QueryAsync("""
                SELECT (SELECT a.NguCanh FROM dbo.AiLuotHoi a JOIN dbo.TinNhanAI t ON t.TinNhanAIId=a.TinNhanAiId
                    WHERE t.NguoiDungId=@u AND t.HoiThoaiId=@id AND a.TinNhanAiId=@last) ctx,
                  (SELECT TOP 1 t.DeXuatHanhTrinhJson FROM dbo.TinNhanAI t WHERE t.NguoiDungId=@u AND t.HoiThoaiId=@id
                    AND t.TinNhanAIId<=@last AND t.DeXuatHanhTrinhJson IS NOT NULL ORDER BY t.TinNhanAIId DESC) proposal
                """,ct,("u",userId),("id",id),("last",last??0));
            var ctx = JsonNode.Parse((string?)state[0]["ctx"] ?? "{}")!.AsObject();
            var previous = StoredProposal.Read((string?)state[0]["proposal"]);
            var prefs = await catalog.Preferences(userId,input.CaNhanHoa,ct);
            var rows = await catalog.Read(prefs.Enabled?userId:null,input,ct);
            var byKey = rows.ToDictionary(AiCatalog.Key);
            if (input.DiSanId!=null && !byKey.ContainsKey($"place:{input.DiSanId}") ||
                input.TinhThanhId!=null && !byKey.ContainsKey($"province:{input.TinhThanhId}")) throw ApiFault.Invalid("Điểm đến không khả dụng.");
            if (ctx["placeId"] is {} place && !byKey.ContainsKey($"place:{place}")) ctx.Remove("placeId");
            if (previous!=null && ctx.Count==0)
            {
                ctx["days"]=previous.Schedule.SoNgay; ctx["departure"]=previous.NgayKhoiHanh?.ToString("yyyy-MM-dd");
                ctx["people"]=previous.SoNguoi; ctx["budget"]=previous.NganSachVnd;
                var first = previous.Diem.Select(p=>byKey.GetValueOrDefault(AiCatalog.Key(p))).FirstOrDefault(p=>p!=null);
                if (first!=null) ctx["provinceId"]=Convert.ToInt32(first["provinceId"]);
            }
            ctx["hasPlan"]=previous!=null && (ctx["hasPlan"]?.GetValue<bool>() ?? true);
            ctx["personalized"]=prefs.Enabled;
            var today = Today;
            var parsed = await Understand(input,ctx,rows,today,ct);
            var explicitInterests = parsed.Context["interests"]?.DeepClone();
            if (prefs.Interests.Count!=0 && explicitInterests is not JsonArray { Count:>0 })
                parsed.Context["interests"]=JsonSerializer.SerializeToNode(prefs.Interests);
            var original = previous?.Diem.Where(p=>byKey.ContainsKey(AiCatalog.Key(p))).ToList()??[];
            if (parsed.Intent=="SUA_HANH_TRINH" && previous!=null && original.Count!=previous.Diem.Count)
                throw new ApiFault(409,"Đề xuất có điểm không còn công khai. Hãy lập lịch mới.");
            var answer = await Post<Answer>("v1/respond", new {
                question=input.CauHoi.Trim(),parsed.Intent,parsed.Context,parsed.Clarify,today,catalog=rows,previous=original
            },ct);
            var updated = answer.Context;
            updated["interests"]=explicitInterests ?? new JsonArray();
            updated.Remove("personalized");
            if (answer.Points.Count==0 && previous!=null && parsed.Intent=="SUA_HANH_TRINH") updated=ctx;
            var schedule = new ProposalSchedule(updated["departure"]?.Deserialize<DateOnly>(),updated["days"]?.GetValue<int>()??1,
                updated["people"]?.GetValue<int>(),updated["budget"]?.GetValue<decimal>());
            if (string.IsNullOrWhiteSpace(answer.AnswerText) || answer.Status is not ("OK" or "HOI_LAI" or "THIEU_DU_LIEU")) throw Invalid();
            var keys = answer.Keys.Concat(answer.Points.Select(AiCatalog.Key)).Distinct().ToArray();
            if (keys.Any(k=>!byKey.ContainsKey(k))) throw Invalid();
            var sources = keys.Select(k=>byKey[k]).Where(r=>SourceType((string)r["kind"]!)!=null).Take(40)
                .Select(r=>new AssistantReference(SourceType((string)r["kind"]!)!,Convert.ToInt32(r["id"]),(string?)r["name"],(string?)r.GetValueOrDefault("url"))).ToList();
            var cards = keys.Take(16).Select(k=>byKey[k]).Select(r=> new {kind=r["kind"] is "faq" or "material" ? "help" : r["kind"],id=r["id"],name=r["name"],
                image=r.GetValueOrDefault("image"),url=r.GetValueOrDefault("url"),price=r.GetValueOrDefault("price"),
                distanceKm=r.GetValueOrDefault("distanceKm"),description=Short((string?)r.GetValueOrDefault("description"))});
            var extra = JsonSerializer.SerializeToNode(new {cards,answer.Costs,answer.Warnings,answer.Suggestions},Json)!.AsObject();
            var turn = new AiTurn(key,updated.ToJsonString(),extra.ToJsonString(),answer.Intent??parsed.Intent,answer.Status,(int)timer.ElapsedMilliseconds);
            var result = new GeminiResult(new GeminiReply(answer.AnswerText,sources.Select(s=>new GeminiCitation(s.Loai,s.Id)).ToList(),answer.Points),"dcds-vi-v3",null,null);
            var msg = await conversations.SaveTurnAsync(userId,id,last,input.CauHoi.Trim(),result,ct,"LOCAL",schedule,turn,async token=>{
                if (keys.Length==0) return;
                var current = (await catalog.Read(prefs.Enabled?userId:null,input,token)).ToDictionary(AiCatalog.Key);
                if (keys.Any(k=>!current.TryGetValue(k,out var fresh) || JsonSerializer.Serialize(fresh)!=JsonSerializer.Serialize(byKey[k]))) throw Conflict();
                ValidatePlan(answer.Points,schedule,current,answer.Costs);
            });
            return new(msg,answer.AnswerText,sources,answer.Points,schedule.NgayKhoiHanh,schedule.SoNgay,extra,schedule.SoNguoi,schedule.NganSachVnd);
        }
        catch (ApiFault ex) when (ex.Status==409 && input.MaYeuCau!=null)
        {
            if (await Replay(userId,id,key,ct) is {} replayed) return replayed;
            throw;
        }
        catch (Exception ex) when (!ct.IsCancellationRequested && (ex is HttpRequestException or TaskCanceledException or JsonException or ApiFault { Status:>=500 }))
        {
            logger.LogWarning("AI worker request failed: {Failure}",ex.GetType().Name);
            await sql.QueryAsync("INSERT dbo.AiThongKe(YDinh,TrangThai,ThoiGianMs) VALUES ('UNKNOWN','LOI',@ms)",ct,("ms",(int)timer.ElapsedMilliseconds));
            throw new ApiFault(503,"Trợ lý Python chưa trả về kết quả hợp lệ. Hãy thử lại, lịch cũ vẫn được giữ.");
        }
        finally { Workers.Release(); }
    }

    private static string? Short(string? text) => text?.Length>180 ? text[..180]+"…" : text;

    internal static void ValidatePlan(List<TripPoint> points,ProposalSchedule schedule,Dictionary<string,Row> rows,JsonObject? costs)
    {
        if (points.Count==0) return;
        if (!TripPlanValidation.IsValid(points,schedule.SoNgay) || schedule.SoNgay is <1 or >14 || schedule.SoNguoi is <1 or >100 ||
            schedule.NganSachVnd is <0 or >99999999999999m ||
            points.Any(p=>p.Gio==null) || points.DistinctBy(p=>(p.Ngay,p.Gio)).Count()!=points.Count) throw Invalid();
        var people=schedule.SoNguoi??1;
        foreach (var point in points)
        {
            if (!rows.TryGetValue(AiCatalog.Key(point),out var row)) throw Conflict();
            var unit = (string?)row.GetValueOrDefault("unit")??"NGUOI_LUOT";
            var price = row["price"] is {} value ? Convert.ToDecimal(value) : (decimal?)null;
            var quantity = unit=="PHONG_DEM" ? Convert.ToInt32(row["capacity"]) is >0 and var cap ? Math.Ceiling((decimal)people/cap) : (decimal?)null : people;
            if (quantity==null) price=null;
            if (price!=point.DonGiaVnd || price!=null && (point.SoLuongTinhGia!=quantity || point.DonViTinhGia!=unit)) throw Conflict();
            if (point.DiSanId!=null && schedule.NgayKhoiHanh is {} date && row["hours"] is Row[] {Length:>0} hours)
            {
                var dow=((int)date.AddDays(point.Ngay-1).DayOfWeek+6)%7+1;
                var start=point.Gio!.Value.ToTimeSpan();
                var end=start+TimeSpan.FromMinutes(Convert.ToInt32(row["duration"]));
                if (!hours.Any(h=>Convert.ToInt32(h["day"])==dow && TimeSpan.Parse((string)h["open"]!)<=start && TimeSpan.Parse((string)h["close"]!)>=end))
                    throw new ApiFault(409,"Giờ tham quan không khớp ngày đã chọn. Hãy yêu cầu trợ lý tính lại lịch.");
            }
            if (point.TraiNghiemId!=null && (schedule.NgayKhoiHanh is not {} day || !((Row[])row["slots"]!).Any(s=>
                Equals(s["date"],day.AddDays(point.Ngay-1).ToString("yyyy-MM-dd")) && Equals(s["start"],point.Gio!.Value.ToString("HH:mm")) && Convert.ToInt32(s["remaining"])>=people))) throw Conflict();
        }
        if (costs!=null && costs["total"]?.GetValue<decimal>()!=points.Sum(p=>(p.DonGiaVnd??0)*(p.SoLuongTinhGia??0))) throw Invalid();
    }
}
