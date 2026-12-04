using Burkard.Invoicing.Api.Persistence;
using Burkard.Invoicing.Domain;
using Microsoft.EntityFrameworkCore;

namespace Burkard.Invoicing.Api.Services;

/// <summary>What the grave overview and the grave search both need to know
/// about the graves for one half-year.</summary>
public sealed record GraveHalfYearFacts(
    HashSet<long> InvoicedIds,
    Dictionary<long, IReadOnlyList<BillableLink>> Links,
    Dictionary<long, int> OpenInvoiceCounts
);

/// <summary>The rule for which graves are on a half-year's list, in one place so
/// the overview and the search never disagree about it.</summary>
public static class GraveOverview
{
    public static async Task<GraveHalfYearFacts> LoadAsync(AppDbContext db, int year, int half)
    {
        var invoicedIds = await db
            .GraveInvoiceRuns.Where(r => r.Year == year && r.Half == half)
            .Select(r => r.GraveId)
            .ToHashSetAsync();

        var links = await GraveBilling.LinksByGraveAsync(db);

        // Every half-year's unpaid invoices per grave, not just this one's: the
        // list's "mark paid" covers them all, and is offered only where there
        // is one.
        var open = await db
            .Invoices.Where(i => i.GraveId != null && i.IsLatestRevision && i.PaidOn == null)
            .GroupBy(i => i.GraveId!.Value)
            .Select(g => new { GraveId = g.Key, Count = g.Count() })
            .ToDictionaryAsync(row => row.GraveId, row => row.Count);

        return new GraveHalfYearFacts(invoicedIds, links, open);
    }

    /// <summary>A grave is due when its term reaches the half-year and its links
    /// bill something in it; one that was invoiced for it anyway stays listed.</summary>
    public static bool IsListed(
        GraveHalfYearFacts facts,
        long graveId,
        DateOnly start,
        DateOnly? end,
        int year,
        int half
    ) =>
        facts.InvoicedIds.Contains(graveId)
        || GraveBilling.IsDue(
            start,
            end,
            facts.Links.GetValueOrDefault(graveId) ?? Array.Empty<BillableLink>(),
            year,
            half
        );

    public static (int Year, int Half) CurrentHalfYear(IClock clock) =>
        HalfYearBilling.HalfYearOf(clock.GetLocalNow());

    /// <summary>First day of the current half-year (January or July).</summary>
    public static DateOnly CurrentHalfYearStart(IClock clock)
    {
        var (year, half) = CurrentHalfYear(clock);
        return new DateOnly(year, half == 1 ? 1 : 7, 1);
    }
}
