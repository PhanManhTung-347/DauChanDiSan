using System.ComponentModel.DataAnnotations;
using DauChanDiSan.Api.Features.CheckIns.DTOs;
using DauChanDiSan.Api.Features.CheckIns.Repositories;
using DauChanDiSan.Api.Shared;
using DauChanDiSan.Api.Shared.DTOs;
using DauChanDiSan.Api.Validation;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace DauChanDiSan.Api.Features.CheckIns;

[ApiController, Route("api/check-in"), Authorize(Policy = Roles.Account)]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class CheckInsController(CheckInRepository checkIns, CurrentUser user) : ControllerBase
{
    [HttpPost]
    public Task<CheckInReceipt> Create(CheckInInput input, CancellationToken ct)
    {
        MediaValidation.RequireKind(input.AnhPath, input.VideoPath);
        MediaValidation.RequireOwner(user.Id, input.AnhPath, input.VideoPath);
        return checkIns.RecordAsync(user.Id, input, ct);
    }

    [HttpGet]
    public Task<PageResult<CheckInDto>> Mine([Range(1, 5000)] int trang = 1,
        [FromQuery] bool coAnh = false, [FromQuery, StringLength(100)] string? q = null,
        CancellationToken ct = default, [FromQuery, Range(1, int.MaxValue)] int? diSanId = null)
        => checkIns.ListAsync(user.Id, trang, coAnh, q, ct, diSanId);

    [HttpGet("tong-quan")]
    public Task<CheckInSummaryDto> Summary(CancellationToken ct) => checkIns.SummaryAsync(user.Id, ct);

    [HttpGet("dau-chan")]
    public Task<CheckInFootprintsDto> Footprints(CancellationToken ct) => checkIns.FootprintsAsync(user.Id, ct);

    // Read-only POSTs so device coordinates do not enter URLs or access logs.
    [HttpPost("gan")]
    public Task<IReadOnlyList<CheckInNearbyPlaceDto>> Nearby(CheckInNearbyQuery query, CancellationToken ct) =>
        checkIns.NearbyAsync(user.Id, query, ct);

    [HttpPost("kiem-tra")]
    public Task<CheckInEligibilityDto> Evaluate(CheckInEligibilityQuery query, CancellationToken ct) =>
        checkIns.EvaluateAsync(user.Id, query, ct);

    [HttpGet("{id:long}")]
    public Task<CheckInDto> Detail(long id, CancellationToken ct) => checkIns.DetailAsync(user.Id, id, ct);

    [HttpPut("{id:long}/hanh-trinh/{hanhTrinhId:long}")]
    public async Task<IActionResult> Attach(long id, long hanhTrinhId, CancellationToken ct)
    {
        await checkIns.AttachAsync(user.Id, id, hanhTrinhId, ct);
        return NoContent();
    }
}
