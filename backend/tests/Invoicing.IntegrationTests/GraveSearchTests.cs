using System;
using System.Collections.Generic;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using Burkard.Invoicing.Api.Persistence;
using Burkard.Invoicing.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace Burkard.Invoicing.IntegrationTests;

public class GraveSearchTests
{
    private static int _counter;

    private static string NextNumber() => $"E-{Interlocked.Increment(ref _counter):D5}";

    private static async Task<long> AddGraveAsync(
        ApiTestHost host,
        string number,
        Action<Grave>? configure = null,
        bool billable = true,
        params (string Name, string Address, string Number)[] recipients
    )
    {
        using var scope = host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var item = await db.InvoiceItems.FirstOrDefaultAsync(i => i.Number == "9001");
        if (item is null)
        {
            if (!await db.VatRates.AnyAsync(v => v.Rate == 7m))
                db.VatRates.Add(new VatRate { Rate = 7m });
            item = new InvoiceItem
            {
                Number = "9001",
                Description = "Grabpflege",
                VatRate = 7m,
                DefaultPrice = 100m,
            };
            db.InvoiceItems.Add(item);
        }
        var grave = new Grave
        {
            GraveNumber = number,
            CemeteryId = TestCemetery.Id,
            StartDate = new DateOnly(2020, 1, 1),
            CreatedAt = new DateOnly(2020, 1, 1),
        };
        configure?.Invoke(grave);
        db.Graves.Add(grave);
        await db.SaveChangesAsync();
        if (billable)
            db.GraveItems.Add(
                new GraveItem
                {
                    GraveId = grave.Id,
                    ItemId = item.Id,
                    Count = 1,
                }
            );
        foreach (var (name, address, recipientNumber) in recipients)
        {
            var recipient = new Recipient
            {
                Number = recipientNumber,
                Name = name,
                Address = address,
            };
            db.Recipients.Add(recipient);
            await db.SaveChangesAsync();
            db.GraveRecipients.Add(
                new GraveRecipient { GraveId = grave.Id, RecipientId = recipient.Id }
            );
        }
        await db.SaveChangesAsync();
        return grave.Id;
    }

    /// <summary>One invoice revision; a revision shares the root of the original
    /// it revises and supersedes the revisions before it.</summary>
    private static async Task<long> AddInvoiceAsync(
        ApiTestHost host,
        long? graveId,
        string number,
        int periodYear = 2025,
        int periodHalf = 2,
        bool paid = false,
        long? rootId = null,
        int revision = 0
    )
    {
        using var scope = host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var baseNumber = number.Split("-R")[0];
        var invoice = new Invoice
        {
            Year = int.Parse(baseNumber[..4]),
            Sequence = int.Parse(baseNumber[5..]),
            RevisionNumber = revision,
            InvoiceNumber = number,
            GraveId = graveId,
            PeriodYear = graveId is null ? null : periodYear,
            PeriodHalf = graveId is null ? null : periodHalf,
            RecipientId = 1,
            RecipientName = "Rechnungsempfänger",
            PaidOn = paid ? new DateOnly(2026, 1, 2) : null,
            GeneratedAt = new DateTime(2026, 1, 1),
        };
        if (rootId is { } root)
        {
            invoice.RootId = root;
            foreach (var older in db.Invoices.Where(i => i.RootId == root))
                older.IsLatestRevision = false;
        }
        db.Invoices.Add(invoice);
        await db.SaveChangesAsync();
        if (rootId is null)
        {
            invoice.RootId = invoice.Id;
            await db.SaveChangesAsync();
        }
        return invoice.Id;
    }

    private static async Task<JsonElement> SearchAsync(
        ApiTestHost host,
        string term,
        int year = 2026,
        int half = 2
    )
    {
        using var client = host.CreateClient();
        var response = await client.GetAsync(
            $"/odata/GraveSearch?term={Uri.EscapeDataString(term)}&year={year}&half={half}"
        );
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        using var json = await ODataJson.ReadAsync(response);
        return json.RootElement.Clone();
    }

    private static List<string> Numbers(JsonElement result) =>
        result
            .GetProperty("value")
            .EnumerateArray()
            .Select(g => g.GetProperty("GraveNumber").GetString()!)
            .ToList();

    [Fact]
    public async Task Refuses_an_invalid_half_year()
    {
        using var host = new ApiTestHost();
        using var client = host.CreateClient();
        foreach (var query in new[] { "term=x&year=2026&half=3", "term=x&half=2" })
        {
            var response = await client.GetAsync($"/odata/GraveSearch?{query}");
            Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
            using var json = await ODataJson.ReadAsync(response);
            Assert.Equal(
                "InvalidHalfYear",
                json.RootElement.GetProperty("error").GetProperty("code").GetString()
            );
        }
    }

    [Fact]
    public async Task An_empty_term_finds_nothing()
    {
        using var host = new ApiTestHost();
        await AddGraveAsync(host, "A-1");
        foreach (var term in new[] { "", " - " })
        {
            var result = await SearchAsync(host, term);
            Assert.Empty(result.GetProperty("value").EnumerateArray());
            Assert.Empty(result.GetProperty("NonGraveInvoices").EnumerateArray());
            Assert.Empty(result.GetProperty("UnknownNumbers").EnumerateArray());
        }
    }

    [Theory]
    [InlineData("K-4711")]
    [InlineData("Südhang")]
    [InlineData("Feld 7")]
    [InlineData("Bergfriedhof")]
    [InlineData("V-2020/9")]
    [InlineData("03/2020")]
    [InlineData("08/2031")]
    [InlineData("Müller")]
    [InlineData("Hauptstraße 12")]
    [InlineData("E-4242")]
    [InlineData("hauptstr müller")]
    public async Task Finds_by_each_value(string term)
    {
        using var host = new ApiTestHost();
        var id = await AddGraveAsync(
            host,
            "K-4711",
            g =>
            {
                g.SiteName = "Südhang";
                g.FieldNumber = "Feld 7";
                g.IsCooperative = true;
                g.ContractNumber = "V-2020/9";
                g.StartDate = new DateOnly(2020, 3, 1);
                g.EndDate = new DateOnly(2031, 8, 1);
            },
            true,
            ("Anna Müller", "Hauptstraße 12", "E-4242")
        );
        await AddGraveAsync(host, "Z-1");

        var result = await SearchAsync(host, term);

        // "Bergfriedhof" is every grave's cemetery, the other terms name one grave
        var expected = term == "Bergfriedhof" ? 2 : 1;
        var rows = result.GetProperty("value").EnumerateArray().ToList();
        Assert.Equal(expected, rows.Count);
        Assert.Contains(rows, r => r.GetProperty("Id").GetInt64() == id);
    }

    [Fact]
    public async Task Tells_where_each_grave_belongs()
    {
        using var host = new ApiTestHost();
        // numbered against the order they are expected in, so a wrong order shows
        await AddGraveAsync(host, "M-1", g =>
        {
            g.SiteName = "Marker";
            g.DeletedAt = new DateTime(2026, 5, 1);
        });
        await AddGraveAsync(host, "M-2", g =>
        {
            g.SiteName = "Marker";
            g.IsCooperative = true;
            g.ContractNumber = "V-1";
        });
        await AddGraveAsync(host, "M-3", g =>
        {
            g.SiteName = "Marker";
            g.EndDate = new DateOnly(2025, 12, 1);
        });
        await AddGraveAsync(host, "M-4", g => g.SiteName = "Marker", billable: false);
        var invoiced = await AddGraveAsync(host, "M-5", g => g.SiteName = "Marker");
        await AddGraveAsync(host, "M-6", g => g.SiteName = "Marker");
        using (var scope = host.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            db.GraveInvoiceRuns.Add(
                new GraveInvoiceRun
                {
                    GraveId = invoiced,
                    Year = 2026,
                    Half = 2,
                    CreatedAt = new DateTime(2026, 7, 1),
                }
            );
            await db.SaveChangesAsync();
        }

        var result = await SearchAsync(host, "Marker");

        var rows = result.GetProperty("value").EnumerateArray().ToList();
        Assert.Equal(
            new[] { "M-6", "M-5", "M-4", "M-3", "M-2", "M-1" },
            rows.Select(r => r.GetProperty("GraveNumber").GetString()).ToArray()
        );
        Assert.Equal(
            new[] { "due", "due", "notDue", "ended", "cooperative", "deleted" },
            rows.Select(r => r.GetProperty("Place").GetString()).ToArray()
        );
        Assert.Equal(
            new[] { false, true, false, false, false, false },
            rows.Select(r => r.GetProperty("Invoiced").GetBoolean()).ToArray()
        );
    }

    [Fact]
    public async Task A_past_half_year_shows_due_before_ended()
    {
        using var host = new ApiTestHost();
        await AddGraveAsync(host, "P-1", g => g.EndDate = new DateOnly(2025, 12, 1));

        var result = await SearchAsync(host, "P-1", 2025, 2);

        Assert.Equal(
            "due",
            Assert
                .Single(result.GetProperty("value").EnumerateArray())
                .GetProperty("Place")
                .GetString()
        );
    }

    [Fact]
    public async Task Invoiced_refers_to_the_selected_half_year()
    {
        using var host = new ApiTestHost();
        var id = await AddGraveAsync(host, "R-1", billable: false);
        using (var scope = host.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            db.GraveInvoiceRuns.Add(
                new GraveInvoiceRun
                {
                    GraveId = id,
                    Year = 2026,
                    Half = 2,
                    CreatedAt = new DateTime(2026, 7, 1),
                }
            );
            await db.SaveChangesAsync();
        }

        var second = Assert.Single(
            (await SearchAsync(host, "R-1", 2026, 2)).GetProperty("value").EnumerateArray()
        );
        Assert.Equal("due", second.GetProperty("Place").GetString());
        Assert.True(second.GetProperty("Invoiced").GetBoolean());

        var first = Assert.Single(
            (await SearchAsync(host, "R-1", 2026, 1)).GetProperty("value").EnumerateArray()
        );
        Assert.Equal("notDue", first.GetProperty("Place").GetString());
        Assert.False(first.GetProperty("Invoiced").GetBoolean());
    }

    [Fact]
    public async Task Counts_open_invoices_of_every_half_year()
    {
        using var host = new ApiTestHost();
        var id = await AddGraveAsync(host, "C-1");
        await AddInvoiceAsync(host, id, "2025-0201", 2025, 2);
        await AddInvoiceAsync(host, id, "2026-0201", 2026, 1, paid: true);
        var original = await AddInvoiceAsync(host, id, "2026-0202", 2026, 2);
        await AddInvoiceAsync(host, id, "2026-0202-R1", 2026, 2, rootId: original, revision: 1);

        var row = Assert.Single(
            (await SearchAsync(host, "C-1")).GetProperty("value").EnumerateArray()
        );

        Assert.Equal(3, row.GetProperty("InvoiceCount").GetInt32());
        Assert.Equal(2, row.GetProperty("OpenInvoiceCount").GetInt32());
    }

    [Theory]
    [InlineData("2025-0153")]
    [InlineData("20250153")]
    [InlineData("2025-0153-R1")]
    [InlineData("Rg.-Nr. 2025-0153 Grabpflege")]
    public async Task Finds_the_grave_of_an_invoice_number(string term)
    {
        using var host = new ApiTestHost();
        var id = await AddGraveAsync(host, "N-1");
        await AddGraveAsync(host, "N-2");
        var original = await AddInvoiceAsync(host, id, "2025-0153");
        var latest = await AddInvoiceAsync(host, id, "2025-0153-R1", rootId: original, revision: 1);

        var result = await SearchAsync(host, term);

        var row = Assert.Single(result.GetProperty("value").EnumerateArray());
        Assert.Equal(id, row.GetProperty("Id").GetInt64());
        var matched = Assert.Single(row.GetProperty("MatchedInvoices").EnumerateArray());
        Assert.Equal(latest, matched.GetProperty("Id").GetInt64());
        Assert.Equal(original, matched.GetProperty("RootId").GetInt64());
        Assert.Equal("2025-0153", matched.GetProperty("InvoiceNumber").GetString());
        Assert.Equal(2025, matched.GetProperty("PeriodYear").GetInt32());
        Assert.Equal(2, matched.GetProperty("PeriodHalf").GetInt32());
        Assert.False(matched.GetProperty("Paid").GetBoolean());
    }

    [Fact]
    public async Task Finds_several_numbers()
    {
        using var host = new ApiTestHost();
        var a = await AddGraveAsync(host, "S-1");
        var b = await AddGraveAsync(host, "S-2");
        await AddGraveAsync(host, "S-3");
        await AddInvoiceAsync(host, a, "2025-0153");
        await AddInvoiceAsync(host, b, "2025-0154");
        await AddInvoiceAsync(host, b, "2025-0155");

        var two = await SearchAsync(host, "2025-0153 2025-0154");
        Assert.Equal(new[] { "S-1", "S-2" }, Numbers(two));

        var same = await SearchAsync(host, "2025-0154 2025-0155");
        var row = Assert.Single(same.GetProperty("value").EnumerateArray());
        Assert.Equal(2, row.GetProperty("MatchedInvoices").GetArrayLength());
    }

    [Fact]
    public async Task A_partial_number_finds_no_invoice()
    {
        using var host = new ApiTestHost();
        var id = await AddGraveAsync(host, "T-1");
        await AddInvoiceAsync(host, id, "2025-0153");

        var result = await SearchAsync(host, "0153");

        Assert.Empty(result.GetProperty("value").EnumerateArray());
    }

    [Fact]
    public async Task A_quote_number_finds_no_invoice()
    {
        using var host = new ApiTestHost();
        var id = await AddGraveAsync(host, "Q-1");
        await AddInvoiceAsync(host, id, "2025-0153");
        using (var scope = host.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var quote = new Quote
            {
                Year = 2025,
                Sequence = 153,
                QuoteNumber = "A2025-0153",
                RecipientId = 1,
                RecipientName = "Angebot",
                GeneratedAt = new DateTime(2025, 1, 1),
            };
            db.Quotes.Add(quote);
            await db.SaveChangesAsync();
            quote.RootId = quote.Id;
            await db.SaveChangesAsync();
        }

        var result = await SearchAsync(host, "A2025-0153");

        Assert.DoesNotContain("Q-1", Numbers(result));
    }

    [Fact]
    public async Task Names_ordinary_and_unknown_numbers()
    {
        using var host = new ApiTestHost();
        var id = await AddGraveAsync(host, "U-1");
        await AddInvoiceAsync(host, id, "2025-0153");
        var plain = await AddInvoiceAsync(host, null, "2025-0150");

        var result = await SearchAsync(host, "2025-0150 2025-0153 2025-9999");

        Assert.Equal(new[] { "U-1" }, Numbers(result));
        var nonGrave = Assert.Single(result.GetProperty("NonGraveInvoices").EnumerateArray());
        Assert.Equal(plain, nonGrave.GetProperty("Id").GetInt64());
        Assert.Equal(plain, nonGrave.GetProperty("RootId").GetInt64());
        Assert.Equal("2025-0150", nonGrave.GetProperty("InvoiceNumber").GetString());
        Assert.Equal(
            new[] { "2025-9999" },
            result.GetProperty("UnknownNumbers").EnumerateArray().Select(n => n.GetString())
        );
    }

    [Fact]
    public async Task A_number_nobody_has_falls_back_to_words()
    {
        using var host = new ApiTestHost();
        await AddGraveAsync(host, "2025-7777");

        var result = await SearchAsync(host, "2025-7777");

        Assert.Equal(new[] { "2025-7777" }, Numbers(result));
        Assert.Empty(result.GetProperty("UnknownNumbers").EnumerateArray());
    }

    [Theory]
    [InlineData("2025-7777")]
    [InlineData("2025-7777 nirgendwo")]
    public async Task A_number_nobody_has_and_no_words_match_is_named(string term)
    {
        using var host = new ApiTestHost();
        await AddGraveAsync(host, "K-1");

        var result = await SearchAsync(host, term);

        Assert.Empty(result.GetProperty("value").EnumerateArray());
        Assert.Equal(
            new[] { "2025-7777" },
            result.GetProperty("UnknownNumbers").EnumerateArray().Select(n => n.GetString())
        );
    }

    [Fact]
    public async Task Finds_the_grave_of_a_deleted_graves_invoice()
    {
        using var host = new ApiTestHost();
        var id = await AddGraveAsync(host, "D-1", g => g.DeletedAt = new DateTime(2026, 5, 1));
        await AddInvoiceAsync(host, id, "2025-0153");

        var result = await SearchAsync(host, "2025-0153");

        var row = Assert.Single(result.GetProperty("value").EnumerateArray());
        Assert.Equal("deleted", row.GetProperty("Place").GetString());
        Assert.Equal(1, row.GetProperty("MatchedInvoices").GetArrayLength());
    }

    [Fact]
    public async Task A_bare_grave_is_found()
    {
        using var host = new ApiTestHost();
        await AddGraveAsync(host, NextNumber(), g => g.SiteName = "Nackt", billable: false);

        var result = await SearchAsync(host, "Nackt");

        var row = Assert.Single(result.GetProperty("value").EnumerateArray());
        Assert.Equal(0, row.GetProperty("Recipients").GetArrayLength());
        Assert.Equal(JsonValueKind.Null, row.GetProperty("EndDate").ValueKind);
        Assert.Equal(0, row.GetProperty("InvoiceCount").GetInt32());
        Assert.Equal(0, row.GetProperty("OpenInvoiceCount").GetInt32());
        Assert.Equal(0, row.GetProperty("MatchedInvoices").GetArrayLength());
    }
}
