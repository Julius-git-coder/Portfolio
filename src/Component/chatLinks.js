const MARKDOWN_LINK_PATTERN = /(!?\[[^\]]*\]\()([^\s)]+)([^)]*\))/g;
const PROTECTED_MARKDOWN_PATTERN = /```[\s\S]*?```|`[^`\n]*`|!?\[[^\]]*\]\([^)]+\)|<[^>\s]+>/g;
const RAW_URL_PATTERN =
  /(?:https?:\/\/|mailto:|tel:|www\.)[^\s<>"'`]+|(?<![@\w])(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}(?::\d{2,5})?(?:[/:?#][^\s<>"'`]*)?/gi;
const WEB_DOMAIN_PATTERN =
  /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}(?::\d{2,5})?(?:[/?#][^\s]*)?$/i;

function normalizeWebUrl(url) {
  if (/^(https?:\/\/|mailto:|tel:)/i.test(url)) return url;
  if (/^www\./i.test(url) || WEB_DOMAIN_PATTERN.test(url)) return `https://${url}`;
  return null;
}

function splitTrailingPunctuation(candidate) {
  let url = candidate;
  let suffix = "";

  while (/[.,!?;:]$/.test(url)) {
    suffix = url.slice(-1) + suffix;
    url = url.slice(0, -1);
  }

  for (const [opening, closing] of [["(", ")"], ["[", "]"]]) {
    while (
      url.endsWith(closing) &&
      url.split(closing).length > url.split(opening).length
    ) {
      suffix = closing + suffix;
      url = url.slice(0, -1);
    }
  }

  return { url, suffix };
}

export function ensureClickableLinks(text) {
  const withNormalizedDestinations = text.replace(
    MARKDOWN_LINK_PATTERN,
    (link, prefix, destination, suffix) => {
      const normalizedUrl = normalizeWebUrl(destination);
      return `${prefix}${normalizedUrl || destination}${suffix}`;
    },
  );
  const protectedMarkdown = [];
  const protectedText = withNormalizedDestinations.replace(
    PROTECTED_MARKDOWN_PATTERN,
    (fragment) => {
      const index = protectedMarkdown.push(fragment) - 1;
      return `@@PROTECTED_MARKDOWN_${index}@@`;
    },
  );

  const linkifiedText = protectedText.replace(RAW_URL_PATTERN, (candidate) => {
    const { url, suffix } = splitTrailingPunctuation(candidate);
    const normalizedUrl = normalizeWebUrl(url);
    return normalizedUrl ? `[${url}](${normalizedUrl})${suffix}` : candidate;
  });

  return linkifiedText.replace(
    /@@PROTECTED_MARKDOWN_(\d+)@@/g,
    (_, index) => protectedMarkdown[Number(index)],
  );
}
