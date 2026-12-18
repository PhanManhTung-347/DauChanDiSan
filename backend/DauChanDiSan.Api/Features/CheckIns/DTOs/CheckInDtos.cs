using System.ComponentModel.DataAnnotations;
using System.Text.Json.Serialization;
using DauChanDiSan.Api.Validation;

namespace DauChanDiSan.Api.Features.CheckIns.DTOs;

public sealed record CheckInInput([Range(1, int.MaxValue)] int DiSanId, [NonEmptyGuid] Guid MaYeuCau,
    [property: JsonRequired][Range(-90, 90)] decimal ViDo, [property: JsonRequired][Range(-180, 180)] decimal KinhDo,
    [Range(typeof(decimal), "0.01", "500")] decimal SaiSoGpsM, [StringLength(500)] string? GhiChu,
    [StringLength(450)] string? AnhPath, [StringLength(450)] string? VideoPath);

public sealed record CheckInDto(
    long CheckInId,
    int DiSanId,
    string TenDiSan,
    DateOnly? NgayDiaPhuong,
    DateTime ThoiGianUtc,
    decimal KhoangCachM,
    string? GhiChu,
    string? AnhPath,
    string? VideoPath,
    string? SlugDiSan = null,
    string? TinhThanh = null,
    string? LoaiDiSan = null,
    string? AnhBiaDiSan = null,
    decimal TamViDo = 0,
    decimal TamKinhDo = 0,
    short BanKinhApDungM = 0,
    long? HanhTrinhId = null);

public sealed record CheckInReceipt(long CheckInId, int DiSanId, DateTime ThoiGianUtc, DateOnly? NgayDiaPhuong,
    decimal KhoangCachM, short BanKinhApDungM);

public sealed record CheckInTodayItemDto(int DiSanId, long CheckInId);

public sealed record CheckInSummaryDto(
    int TongCheckIn,
    int SoDiSanDaDen,
    int TongDiSanCongKhai,
    int SoTinhThanhDaDen,
    int SoCheckInCoAnh,
    int SoCheckInHomNay,
    IReadOnlyList<int> DaCheckInHomNayIds,
    DateTime? LanCuoiUtc,
    IReadOnlyList<CheckInTodayItemDto>? CheckInHomNay = null);

public sealed record CheckInMapPointDto(
    int DiSanId,
    string TenDiSan,
    string? SlugDiSan,
    string TinhThanh,
    string LoaiDiSan,
    string? AnhBiaDiSan,
    decimal TamViDo,
    decimal TamKinhDo,
    int SoLanCheckIn,
    DateOnly? LanDauNgay,
    DateOnly? LanCuoiNgay,
    DateTime LanCuoiUtc,
    long CheckInGanNhatId,
    string? AnhGanNhatPath,
    string? GhiChuGanNhat);

public sealed record CheckInTrailItemDto(
    long CheckInId,
    int DiSanId,
    string TenDiSan,
    string? SlugDiSan,
    string TinhThanh,
    DateOnly? NgayDiaPhuong,
    DateTime ThoiGianUtc,
    decimal KhoangCachM,
    short BanKinhApDungM,
    string? GhiChu,
    string? AnhPath,
    decimal TamViDo,
    decimal TamKinhDo);

public sealed record CheckInFootprintsDto(
    int TongDiSanDaDen,
    int TongCheckIn,
    IReadOnlyList<CheckInMapPointDto> DiemDaDen,
    IReadOnlyList<CheckInTrailItemDto> HanhTrinh);

public sealed record CheckInNearbyPlaceDto(
    int DiSanId,
    string Slug,
    string Ten,
    string TinhThanh,
    string LoaiDiSan,
    string DiaChi,
    decimal ViDo,
    decimal KinhDo,
    short BanKinhCheckInM,
    short SaiSoGpsToiDaM,
    string? AnhBiaPath,
    decimal KhoangCachM,
    bool TrongBanKinh,
    bool DaCheckInHomNay);

public sealed record CheckInNearbyQuery(
    [property: JsonRequired][Range(-90, 90)] decimal ViDo,
    [property: JsonRequired][Range(-180, 180)] decimal KinhDo,
    [Range(100, 200000)] int? BanKinhM = null,
    [Range(1, 50)] int GioiHan = 16);

public sealed record CheckInEligibilityQuery(
    [Range(1, int.MaxValue)] int DiSanId,
    [property: JsonRequired][Range(-90, 90)] decimal ViDo,
    [property: JsonRequired][Range(-180, 180)] decimal KinhDo,
    [Range(typeof(decimal), "0.01", "1000000")] decimal SaiSoGpsM);

public sealed record CheckInEligibilityDto(
    int DiSanId,
    string? TenDiSan,
    bool CongKhai,
    decimal? KhoangCachM,
    short? BanKinhCheckInM,
    short? SaiSoGpsToiDaM,
    decimal SaiSoGpsM,
    bool TrongBanKinh,
    bool GpsDatChuan,
    bool DaCheckInHomNay,
    bool HopLe,
    string? LyDo,
    long? CheckInHomNayId = null);
