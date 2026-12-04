using System.Text.RegularExpressions;

namespace Burkard.Invoicing.Api.Services;

/// <summary>Invoice numbers in a search term. A word that reads as one ("2026-0153",
/// "20260153", "Nr.2026-0153", "2026-0153-R2") names the invoice's base number; a quote
/// number ("A2026-0153") is not an invoice and does not count.</summary>
public static partial class InvoiceNumberTerm
{
    [GeneratedRegex(
        @"^(?<prefix>[A-Za-zÄÖÜäöü.:#/-]*)(?<year>\d{4})-?(?<seq>\d{4})(-R\d+)?$",
        RegexOptions.IgnoreCase
    )]
    private static partial Regex NumberWord();

    /// <summary>The distinct base numbers ("2026-0153") the term names, in the order they
    /// appear; empty when it names none.</summary>
    public static IReadOnlyList<string> BaseNumbers(string? term)
    {
        var numbers = new List<string>();
        foreach (var word in SearchWords.Of(term ?? ""))
        {
            var match = NumberWord().Match(word.Trim(Punctuation(word)));
            if (!match.Success)
                continue;
            var prefix = new string(match.Groups["prefix"].Value.Where(char.IsLetter).ToArray());
            if (prefix.Equals("A", StringComparison.OrdinalIgnoreCase))
                continue;
            var number = $"{match.Groups["year"].Value}-{match.Groups["seq"].Value}";
            if (!numbers.Contains(number))
                numbers.Add(number);
        }
        return numbers;
    }

    /// <summary>The characters around the word that are no letter or digit.</summary>
    private static char[] Punctuation(string word) =>
        word.Where(c => !char.IsLetterOrDigit(c)).Distinct().ToArray();
}
