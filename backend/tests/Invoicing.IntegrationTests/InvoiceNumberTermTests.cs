using Burkard.Invoicing.Api.Services;
using Xunit;

namespace Burkard.Invoicing.IntegrationTests;

public class InvoiceNumberTermTests
{
    [Theory]
    [InlineData("2026-0153")]
    [InlineData("20260153")]
    [InlineData("2026-0153-R2")]
    [InlineData("2026-0153-r2")]
    [InlineData("RE2026-0153")]
    [InlineData("Nr.2026-0153")]
    [InlineData("Rg.-Nr. 2026-0153 Grabpflege")]
    [InlineData("(2026-0153)")]
    [InlineData("2026-0153,")]
    [InlineData("RE-2026-0153")]
    [InlineData("Nr:2026-0153")]
    [InlineData("Rg-Nr.2026-0153")]
    [InlineData("#2026-0153")]
    [InlineData("-2026-0153")]
    public void Finds_the_base_number(string term)
    {
        Assert.Equal(["2026-0153"], InvoiceNumberTerm.BaseNumbers(term));
    }

    [Fact]
    public void Finds_every_number_once()
    {
        Assert.Equal(
            ["2026-0153", "2026-0154"],
            InvoiceNumberTerm.BaseNumbers("2026-0153 2026-0154 2026-0153")
        );
    }

    [Theory]
    [InlineData("A2026-0153")]
    [InlineData("a2026-0153")]
    [InlineData("A.2026-0153")]
    [InlineData("A-2026-0153")]
    [InlineData("A:2026-0153")]
    [InlineData("0153")]
    [InlineData("12")]
    [InlineData("2026-015")]
    [InlineData("2026-01534")]
    [InlineData("müller")]
    [InlineData("")]
    [InlineData("   ")]
    [InlineData(" - ")]
    [InlineData(null)]
    public void Finds_none(string? term)
    {
        Assert.Empty(InvoiceNumberTerm.BaseNumbers(term));
    }
}
