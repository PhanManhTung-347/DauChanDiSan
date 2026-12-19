namespace DauChanDiSan.Api.Shared;

public static class CatalogVisibility
{
    public static bool IncludeDemo(IWebHostEnvironment environment, IConfiguration? config = null) =>
        config?.GetValue<bool?>("Catalog:IncludeDemo") ?? environment.IsDevelopment();
}
