FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src

COPY ["DauChanDiSan.Api/DauChanDiSan.Api.csproj", "DauChanDiSan.Api/"]
RUN dotnet restore "DauChanDiSan.Api/DauChanDiSan.Api.csproj"

COPY DauChanDiSan.Api/ DauChanDiSan.Api/
WORKDIR /src/DauChanDiSan.Api
RUN dotnet publish "DauChanDiSan.Api.csproj" -c Release -o /app/publish /p:UseAppHost=false

FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS final
WORKDIR /app

RUN apt-get update \
    && apt-get install -y --no-install-recommends curl \
    && rm -rf /var/lib/apt/lists/* \
    && mkdir -p /app/App_Data/uploads /app/App_Data/logs \
    && chown -R app:app /app/App_Data

COPY --from=build --chown=app:app /app/publish .

ENV ASPNETCORE_HTTP_PORTS=8080 \
    DOTNET_EnableDiagnostics=0

USER app
EXPOSE 8080

HEALTHCHECK --interval=15s --timeout=5s --start-period=25s --retries=5 \
    CMD curl -fsS http://127.0.0.1:8080/api/health || exit 1

ENTRYPOINT ["dotnet", "DauChanDiSan.Api.dll"]
