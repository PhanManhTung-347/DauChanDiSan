using System.Text.Json;
using System.Text.RegularExpressions;
using DauChanDiSan.Api.Features.Trips.DTOs;
using DauChanDiSan.Api.Validation;

namespace DauChanDiSan.Api.Features.Trips;

// Lives in the existing proposal JSON, so a reopened chat and a revision both use the
// original schedule, even when the last day had no public stops to suggest.
public sealed record ProposalSchedule(DateOnly? NgayKhoiHanh, int SoNgay, int? SoNguoi, decimal? NganSachVnd);
internal sealed record StoredProposal(List<TripPoint> Diem, DateOnly? NgayKhoiHanh, int? SoNgay, int? SoNguoi, decimal? NganSachVnd)
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public static StoredProposal? Read(string? value)
    {
        if (value is null) return null;
        try
        {
            var plan = JsonSerializer.Deserialize<StoredProposal>(value, Json);
            return plan?.Diem is { Count: > 0 } && TripPlanValidation.IsValid(plan.Diem, 90) ? plan : null;
        }
        catch (JsonException) { return null; }
    }

    public ProposalSchedule Schedule => new(NgayKhoiHanh,
        Math.Max(SoNgay is >= 1 and <= 90 ? SoNgay.Value : 1, Diem.Max(p => p.Ngay)), SoNguoi, NganSachVnd);
}

internal static class PlanRequest
{
    public static int Duration(string words, int fallback)
    {
        var m = Regex.Match(words, @"\b(\d{1,3}|muoi(?: (?:mot|hai|ba|bon|tu))?|mot|hai|ba|bon|nam|sau|bay|tam|chin) ngay\b");
        if (!m.Success) return fallback;
        return m.Groups[1].Value switch {
            "mot" => 1, "hai" => 2, "ba" => 3, "bon" => 4, "nam" => 5, "sau" => 6, "bay" => 7,
            "tam" => 8, "chin" => 9, "muoi" => 10, "muoi mot" => 11, "muoi hai" => 12,
            "muoi ba" => 13, "muoi bon" or "muoi tu" => 14,
            var n => Math.Clamp(int.Parse(n), 1, 14)
        };
    }
}
