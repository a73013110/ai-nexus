using AiNexus.Data.App;
using AiNexus.Data.App.Identity;
using AiNexus.Features.Admin.AccessControl;
using AiNexus.Features.Admin.Identity;
using AiNexus.Features.Admin.Identity.Users;
using AiNexus.Features.Admin.Organization;
using AiNexus.Features.Platform.Inference.Models;
using AiNexus.Platform.Auditing;
using AiNexus.Platform.Modules;
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.EntityFrameworkCore;

namespace AiNexus.Features.Platform.Account;

/// <summary><paramref name="PrimaryUnitId"/> 只當畫面上單位條件的預設值，不是授權依據；沒有有效所屬時為 null。</summary>
public sealed record MeDto(Guid Id, string Account, string DisplayName, Guid? PrimaryUnitId, PreferencesDto Preferences, string CsrfToken, Guid? ActiveRunId, AccessDto Access);

/// <summary>登入者資料、主要單位、外觀偏好、新的 CSRF token、進行中的生成任務與存取權限。</summary>
internal sealed class GetMe(AppDbContext db, IAntiforgery csrf, AccessView access, OrganizationDirectory organization, ModelPresentation models) : IEndpointSlice
{
    public static void MapEndpoints(RouteGroupBuilder routes) => routes
        .MapGet("/me", (HttpContext http, ICurrentUser user, GetMe handler, CancellationToken ct) =>
            handler.HandleAsync(http, user.User, ct))
        .NotAudited("每個頁面載入都會查詢的自身資料")
        .WithName("GetMe");

    public async Task<MeDto> HandleAsync(HttpContext http, User user, CancellationToken ct)
    {
        var active = await db.GenerationRuns.AsNoTracking().Where(x => x.ActiveOwnerId == user.Id).Select(x => (Guid?)x.Id).SingleOrDefaultAsync(ct);
        return new MeDto(user.Id, UserAccounts.LoginName(user), user.DisplayName, await organization.PrimaryUnitAsync(user.Id, ct),
            models.Preferences(user.Preferences), csrf.GetAndStoreTokens(http).RequestToken!, active, await access.ForUserAsync(user.Id, ct));
    }
}
