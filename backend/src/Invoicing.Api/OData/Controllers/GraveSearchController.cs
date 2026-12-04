using System.Globalization;
using Burkard.Invoicing.Api.Persistence;
using Burkard.Invoicing.Api.Services;
using Burkard.Invoicing.Domain;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.OData.Routing.Controllers;
using Microsoft.EntityFrameworkCore;

namespace Burkard.Invoicing.Api.OData.Controllers;

[Route("odata")]
public class GraveSearchController : ODataController
{
    private static readonly char[] Punctuation = "-.,;:()".ToCharArray();

    private readonly AppDbContext _db;
    private readonly IClock _clock;

    public GraveSearchController(AppDbContext db, IClock clock)
    {
        _db = db;
        _clock = clock;
    }

    /// <summary>Every grave the term finds, whatever its place, for the grave
    /// page's one search. A term that names invoice numbers finds the graves of
    /// those invoices; otherwise its words are looked for in the grave's own
    /// values and its recipients'.</summary>
    [HttpGet("GraveSearch")]
    public async Task<IActionResult> Search(
        [FromQuery] string? term,
        [FromQuery] int? year,
        [FromQuery] int? half
    )
    {
        if (year is not { } y || half is not (1 or 2))
        {
            return BadRequest(
                new
                {
                    error = new
                    {
                        code = "InvalidHalfYear",
                        message = "A year and a half (1 or 2) are required.",
                    },
                }
            );
        }
        var h = half.Value;

        // a term of punctuation alone ("-") has no word to look for
        var words = SearchWords
            .Of(term ?? "")
            .Where(w => w.Any(c => Array.IndexOf(Punctuation, c) < 0))
            .ToArray();
        if (words.Length == 0)
            return Answer([], [], []);
        var wordTerm = string.Join(' ', words);

        var numbers = InvoiceNumberTerm.BaseNumbers(term);
        var matched = new Dictionary<long, List<MatchedInvoice>>();
        var nonGrave = new List<NonGraveInvoice>();
        var unknown = new List<string>();
        foreach (var number in numbers)
        {
            var invoice = await _db
                .Invoices.AsNoTracking()
                .Where(i =>
                    i.IsLatestRevision
                    && (i.InvoiceNumber == number || i.InvoiceNumber.StartsWith(number + "-R"))
                )
                .OrderByDescending(i => i.RevisionNumber)
                .FirstOrDefaultAsync();
            if (
                invoice is null
                || InvoiceNumberFormatter.StripRevision(invoice.InvoiceNumber) != number
            )
            {
                unknown.Add(number);
            }
            else if (invoice.GraveId is { } graveId)
            {
                if (!matched.TryGetValue(graveId, out var list))
                    matched[graveId] = list = [];
                list.Add(
                    new MatchedInvoice(
                        invoice.Id,
                        invoice.RootId,
                        number,
                        invoice.PeriodYear,
                        invoice.PeriodHalf,
                        invoice.PaidOn != null
                    )
                );
            }
            else
            {
                nonGrave.Add(new NonGraveInvoice(invoice.Id, invoice.RootId, number));
            }
        }

        // found numbers decide the search; none found falls back to the words
        var byNumber = matched.Count > 0 || nonGrave.Count > 0;

        var graves = await _db
            .Graves.AsNoTracking()
            .Select(g => new
            {
                g.Id,
                g.GraveNumber,
                g.FieldNumber,
                g.SiteName,
                g.CemeteryId,
                CemeteryName = g.Cemetery.Name,
                g.ContractNumber,
                g.StartDate,
                g.EndDate,
                g.IsCooperative,
                g.DeletedAt,
            })
            .ToListAsync();
        var recipients = (
            await _db
                .GraveRecipients.AsNoTracking()
                .OrderBy(gr => gr.Id)
                .Select(gr => new
                {
                    gr.GraveId,
                    gr.Recipient.Id,
                    gr.Recipient.Name,
                    gr.Recipient.Address,
                    gr.Recipient.Number,
                })
                .ToListAsync()
        )
            .GroupBy(r => r.GraveId)
            .ToDictionary(g => g.Key, g => g.ToList());

        var rows = graves
            .Where(g =>
                byNumber
                    ? matched.ContainsKey(g.Id)
                    : SearchWords.InAny(
                        wordTerm,
                        [
                            g.GraveNumber,
                            g.SiteName,
                            g.FieldNumber,
                            g.CemeteryName,
                            g.ContractNumber,
                            Month(g.StartDate),
                            g.EndDate is { } end ? Month(end) : null,
                            .. (recipients.GetValueOrDefault(g.Id) ?? []).SelectMany(r =>
                                new[] { r.Name, r.Address, r.Number }
                            ),
                        ]
                    )
            )
            .ToList();

        // a number nobody has is named unless the words found something instead
        if (!byNumber && rows.Count > 0)
            unknown.Clear();

        var ids = rows.Select(g => g.Id).ToHashSet();
        var counts = await _db
            .Invoices.Where(i =>
                i.GraveId != null && i.IsLatestRevision && ids.Contains(i.GraveId.Value)
            )
            .GroupBy(i => i.GraveId!.Value)
            .Select(g => new
            {
                GraveId = g.Key,
                Count = g.Count(),
                Open = g.Count(i => i.PaidOn == null),
            })
            .ToDictionaryAsync(c => c.GraveId);

        var facts = await GraveOverview.LoadAsync(_db, y, h);
        var currentStart = GraveOverview.CurrentHalfYearStart(_clock);

        var value = rows.Select(g =>
            {
                var place =
                    g.DeletedAt != null ? "deleted"
                    : g.IsCooperative ? "cooperative"
                    : GraveOverview.IsListed(facts, g.Id, g.StartDate, g.EndDate, y, h) ? "due"
                    : g.EndDate is { } e && e < currentStart ? "ended"
                    : "notDue";
                var invoiced = place == "due" && facts.InvoicedIds.Contains(g.Id);
                var hits = matched.GetValueOrDefault(g.Id) ?? [];
                var count = counts.GetValueOrDefault(g.Id);
                return (
                    Order: (
                        hits.Count > 0 ? 0 : 1,
                        place switch
                        {
                            "due" => invoiced ? 1 : 0,
                            "notDue" => 2,
                            "ended" => 3,
                            "cooperative" => 4,
                            _ => 5,
                        }
                    ),
                    g.GraveNumber,
                    Row: new
                    {
                        g.Id,
                        g.GraveNumber,
                        g.FieldNumber,
                        g.SiteName,
                        g.CemeteryId,
                        g.CemeteryName,
                        g.StartDate,
                        g.EndDate,
                        Recipients = (recipients.GetValueOrDefault(g.Id) ?? []).Select(r => new
                        {
                            r.Id,
                            r.Name,
                            r.Address,
                        }),
                        Place = place,
                        Invoiced = invoiced,
                        g.DeletedAt,
                        InvoiceCount = count?.Count ?? 0,
                        OpenInvoiceCount = count?.Open ?? 0,
                        MatchedInvoices = hits,
                    }
                );
            })
            .OrderBy(r => r.Order.Item1)
            .ThenBy(r => r.Order.Item2)
            .ThenBy(r => r.GraveNumber, StringComparer.Ordinal)
            .Select(r => (object)r.Row)
            .ToList();

        return Answer(value, nonGrave, unknown);
    }

    private static string Month(DateOnly date) =>
        date.ToString("MM/yyyy", CultureInfo.InvariantCulture);

    private JsonResult Answer(
        IReadOnlyList<object> value,
        IReadOnlyList<NonGraveInvoice> nonGrave,
        IReadOnlyList<string> unknown
    ) =>
        new(
            new
            {
                value,
                NonGraveInvoices = nonGrave,
                UnknownNumbers = unknown,
            },
            ODataJsonDefaults.PascalCase
        );

    private sealed record MatchedInvoice(
        long Id,
        long RootId,
        string InvoiceNumber,
        int? PeriodYear,
        int? PeriodHalf,
        bool Paid
    );

    private sealed record NonGraveInvoice(long Id, long RootId, string InvoiceNumber);
}
