using System.Globalization;
using System.Text;

namespace DauChanDiSan.Api.Shared;

internal static class AdministrativeCode
{
    // Identifiers are assigned only on creation; changing a display name must not change its references.
    public static string Create(string name, int length = 40)
    {
        var code = new StringBuilder();
        foreach (var c in name.Normalize(NormalizationForm.FormD).ToUpperInvariant())
        {
            if (CharUnicodeInfo.GetUnicodeCategory(c) == UnicodeCategory.NonSpacingMark) continue;
            if (c == 'Đ') code.Append('D');
            else if (char.IsAsciiLetterOrDigit(c)) code.Append(c);
            else if (code.Length > 0 && code[^1] != '_') code.Append('_');
            if (code.Length >= length - 9) break;
        }
        var prefix = code.Length > 0 ? code.ToString().TrimEnd('_') : "MUC";
        return prefix + "_" + Guid.NewGuid().ToString("N")[..8].ToUpperInvariant();
    }
}
