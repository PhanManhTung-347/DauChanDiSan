using System.Security.Claims;
using System.Text.Json;
using DauChanDiSan.Api.Data;
using DauChanDiSan.Api.Features.Trips;
using DauChanDiSan.Api.Features.Trips.DTOs;
using DauChanDiSan.Api.Features.Trips.Repositories;
using DauChanDiSan.Api.Shared;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;

// Only use a disposable database created by running the installer with a test database name.
const string fixture = "DcdsAiTest_Port15";
var builder = WebApplication.CreateBuilder(new WebApplicationOptions { EnvironmentName="Development" });
await using var db = new DauChanDiSanDbContext(new DbContextOptionsBuilder<DauChanDiSanDbContext>().UseSqlServer(
    $"Server=localhost;Database={fixture};Trusted_Connection=True;TrustServerCertificate=True").Options);
var ct=CancellationToken.None;
var sql=new SqlProcedures(db);
if (!Equals((await sql.QueryAsync("SELECT DB_NAME() Name",ct)).Single()["Name"],fixture)) throw new Exception("Wrong database");
var uid = await db.NguoiDungs.Where(n=>n.FirebaseUid=="demo-lan").Select(n=>n.NguoiDungId).SingleAsync();
var cat = new AiCatalog(sql,builder.Environment);
var rows = await cat.Read(null,new AskInput("test",null,null,null,ViDo:16.4,KinhDo:107.6),ct);
Console.WriteLine(string.Join(", ",rows.GroupBy(AiCatalog.Key).Select(g=>g.Single()).GroupBy(x=>x["kind"]).Select(g=>$"{g.Key}: {g.Count()}")));
void Check(bool ok,string reason) { if (!ok) throw new Exception(reason); }
Check(rows.Any(r=>r["kind"] is "place" && r.ContainsKey("distanceKm")),"distance");
Check(!rows.Any(r=>r["kind"] is "trip" || r.GetValueOrDefault("favorite") is true),"privacy");
await cat.Read(uid,new AskInput("test",null,null,null),ct);
await cat.Preferences(uid,true,ct);
var admin = new AiManagementController(db,sql);
await admin.Sources(ct);
await admin.Gaps(ct);
await admin.Statistics("THANG",ct);
var faq=new AiFaqInput("FAQ smoke "+Guid.NewGuid(),"Dữ liệu kiểm thử cô lập",null,true,null);
var created=(Dictionary<string,object?>)((Microsoft.AspNetCore.Mvc.ObjectResult)await admin.Create(faq,ct)).Value!;
var fid=(int)created["FaqId"]!;
var version=(byte[])created["PhienBan"]!;
await admin.Edit(fid,faq with {HoatDong=false,PhienBan=version},ct);
try {await admin.Delete(fid,version,ct);throw new Exception("stale FAQ");}catch(ApiFault e) when(e.Status==409){}
var ver=(byte[])(await sql.QueryAsync("SELECT PhienBan FROM dbo.AiFAQ WHERE FaqId=@id",ct,("id",fid))).Single()["PhienBan"]!;
await admin.Delete(fid,ver,ct);
await admin.Index("DI_SAN",1,new AiIndexInput(false),ct);
var limited=await cat.Read(null,new AskInput("test",null,null,null),ct);
Check(!limited.Any(x=>AiCatalog.Key(x)=="place:1" || Equals(x.GetValueOrDefault("placeId"),1)),"hidden parent");
await admin.Index("DI_SAN",1,new AiIndexInput(true),ct);
if (args.Contains("catalog")) return;
var repo = new ConversationRepository(db,sql);
var user = new CurrentUser(new HttpContextAccessor { HttpContext = new DefaultHttpContext { User = new ClaimsPrincipal(new ClaimsIdentity([new Claim("sql_id",uid.ToString())])) } });
var trips = new TripsController(db,sql,user,builder.Environment);
using var client = new HttpClient { BaseAddress = new Uri("http://127.0.0.1:8192/") };
client.DefaultRequestHeaders.Add("X-AI-Key", Environment.GetEnvironmentVariable("AI_INTERNAL_KEY")
    ?? throw new InvalidOperationException("Set AI_INTERNAL_KEY for the test worker on port 8192."));
var ai = new PythonAssistant(client,cat,repo,sql,new ConfigurationBuilder().Build(),NullLogger<PythonAssistant>.Instance);
long id=await repo.CreateAsync(uid,"AI smoke",ct), last=0;
async Task<AssistantResponse> Ask(string text,bool gps=false)
{
    var input=new AskInput(text,null,null,null,MaYeuCau:Guid.NewGuid(),TinNhanTruocId:last,ViDo:gps?16.4:null,KinhDo:gps?107.6:null);
    var result=await ai.AskAsync(uid,id,input,ct);
    Console.WriteLine($"{text} => {result.TraLoi} ({result.Diem.Count} điểm, {result.Nguon.Count} nguồn)");
    Check((await ai.AskAsync(uid,id,input,ct)).TinNhanAiId==result.TinNhanAiId,"dedup");
    last=result.TinNhanAiId;
    return result;
}
var first=await Ask("Lập hành trình đi Huế 3 ngày, 2 người, tổng 5 triệu");
Check(first.Diem.Count>0 && first.SoNgay==3 && first.SoNguoi==2 && first.NganSachVnd==5000000,"initial plan");
var next=await Ask("Nếu đi 4 người thì sao?");
Check(next.SoNguoi==4 && next.SoNgay==3 && next.NganSachVnd==5000000 && next.Diem.Count>0,"context");
var start=next.NgayKhoiHanh??DateOnly.FromDateTime(DateTime.UtcNow.AddHours(7));
await trips.Create(new TripCreateInput("AI smoke",start,start.AddDays(2),null,next.TinNhanAiId,null),ct);
var feedback=new AiFeedbackController(db,sql,user);
await feedback.Rate(last,new AiFeedbackInput(false),ct);
await feedback.Rate(last,new AiFeedbackInput(true),ct);
var detail=await repo.DetailAsync(uid,id,ct);
Check(detail.TinNhan.Last().BoSung?["feedback"]?.GetValue<bool>()==true,"feedback update");
try { await feedback.Rate(detail.TinNhan.First().TinNhanAiId,new AiFeedbackInput(true),ct);throw new Exception("user message vote"); }catch(ApiFault e) when(e.Status==404){}
await admin.Statistics("NGAY",ct);
Check(detail.TinNhan.Count==4 && detail.TinNhan.Last().BoSung?["cards"]!=null,"history");
try { await ai.AskAsync(uid,id,new AskInput("test",null,null,null,TinNhanTruocId:0),ct);throw new Exception("stale write"); } catch (ApiFault fault) when (fault.Status==409) {}
try { await ai.AskAsync(-1,id,new AskInput("test",null,null,null),ct);throw new Exception("ownership"); } catch (ApiFault fault) when (fault.Status==404) {}
id=await repo.CreateAsync(uid,"Kiến thức",ct); last=0;
Check((await Ask("Giá vé Đại Nội Huế bao nhiêu?")).Nguon.Count>0,"citation");
await Ask("Lịch sử Đại Nội Huế có gì đặc biệt?");
await Ask("Di sản gần tôi",true);
await Ask("Có nhiệm vụ nào đang mở?");
id=await repo.CreateAsync(uid,"Thử nghiệm",ct); last=0;
await Ask("Lập lịch Hội An 2 ngày cho 2 người");
await Ask("Bỏ bữa trưa ngày 1");
await Ask("Đổi khách sạn rẻ hơn");
await Ask("Tính lại tổng chi phí");
Console.WriteLine("AI smoke passed");
