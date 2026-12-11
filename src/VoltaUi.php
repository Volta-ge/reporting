<?php

declare(strict_types=1);

namespace Volta\Funnel;

/**
 * Volta look for the live PHP pages (2026-12-08, user: every page light + Georgian by default with a ქარ / EN switch,
 * full screen width, numbers as large as fit, calm navy / lime colours).
 *
 * PHP port of volta-analytics-new-db/ui/build_ui.py: injects ui.css + i18n.js + a Georgian dictionary into a page at
 * serve time. Used for pages whose committed HTML does not carry the layer (For Sales, For Marketing); the main
 * dashboard's committed deals_amount_migration.html already has it (refresh_analytics_new_db.py runs build_ui.py).
 * Idempotent: a page that already has the layer is returned unchanged. Never throws: on any problem the page is
 * served as it was (English, old look).
 */
final class VoltaUi
{
    private const UI_DIR = __DIR__ . '/../volta-analytics-new-db/ui';

    /** @param string $dict dictionary path relative to the ui folder, e.g. 'pages/for_sales.ka.json' */
    public static function apply(string $html, string $dict = 'ka.json'): string
    {
        try {
            if (strpos($html, '<!-- ui-script-start -->') !== false) {
                return $html;
            }
            $css = @file_get_contents(self::UI_DIR . '/ui.css');
            $js = @file_get_contents(self::UI_DIR . '/i18n.js');
            if ($css === false || $js === false) {
                return $html;
            }
            $ka = is_file(self::UI_DIR . '/' . $dict)
                ? json_decode((string) file_get_contents(self::UI_DIR . '/' . $dict), true) : [];
            $ka = array_filter(is_array($ka) ? $ka : [], static fn ($v) => $v !== '' && $v !== null);
            $blob = $ka ? json_encode($ka, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) : '{}';
            if ($blob === false || stripos($blob, '</script') !== false || stripos($css, '</style') !== false) {
                return $html;
            }
            $gz = gzencode($blob, 9);
            if ($gz === false) {
                return $html;
            }
            $pos = strpos($js, '__KA__');
            if ($pos === false) {
                return $html;
            }
            $js = substr_replace($js, '"' . base64_encode($gz) . '"', $pos, strlen('__KA__'));
            $html = str_replace("\r\n", "\n", $html);   // committed builds are CRLF on Windows checkouts; build_ui.py reads them as \n too
            $html = str_replace(
                "    if (t === 'dark' || t === 'light') document.documentElement.setAttribute('data-theme', t);\n",
                "    document.documentElement.setAttribute('data-theme', t === 'dark' ? 'dark' : 'light');   // default light (standing rule 2026-12-08)\n",
                $html
            );

            // language layer early (first paint already Georgian): before </head>; in a head-less page right after the
            // theme script, else after the <title>, else at the top (same order as build_ui.py)
            $script = "<!-- ui-script-start -->\n<script>\n" . $js . "</script>\n<!-- ui-script-end -->\n";
            $i = strpos($html, '</head>');
            if ($i === false) {
                if (preg_match("/<script>\\s*\\(function \\(\\) \\{\\s*try \\{\\s*var t = localStorage\\.getItem\\('voltaTheme'\\).*?<\\/script>\\n?/s", $html, $m, PREG_OFFSET_CAPTURE)
                    || preg_match('/<\/title>\n?/', $html, $m, PREG_OFFSET_CAPTURE)) {
                    $i = $m[0][1] + strlen($m[0][0]);
                } else {
                    $i = 0;
                }
            }
            $html = substr($html, 0, $i) . $script . substr($html, $i);

            // style last, after the page's own <style>, so it wins
            $style = "<!-- ui-style-start -->\n<style id=\"ui-style\">\n" . $css . "</style>\n<!-- ui-style-end -->\n";
            $j = strrpos($html, '</body>');
            if ($j === false) {
                $j = strlen($html);
            }
            return substr($html, 0, $j) . $style . substr($html, $j);
        } catch (\Throwable $e) {
            return $html;
        }
    }
}
