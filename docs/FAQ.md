# AIACTA FAQ

## What is AIACTA?

AIACTA (AI Architecture for Content Transparency and Attribution) is an open standard, released under Apache 2.0, that lets publishers declare how AI systems may use their content, see which pages AI providers crawled, receive signed notifications when content is cited, and be credited. It has five proposals: crawl manifests, citation webhooks, referrer headers, `ai-attribution.txt` and the AAC fair-reward framework. See the [README](../README.md) and [`docs/proposals/`](./proposals/).

## What is `ai-attribution.txt`?

A plain-text file a publisher serves at `/.well-known/ai-attribution.txt`. It states which crawl purposes are allowed (`Allow-Purpose`, `Disallow-Purpose`), whether citation and a source link are required, a citation webhook URL, a reward tier, a content licence and contact details. The format is defined in [Proposal 4](./proposals/proposal-4-ai-attribution-txt.md).

## How do I create and check one?

Copy the minimal example in the [README](../README.md#for-publishers), place it at `https://yourdomain.com/.well-known/ai-attribution.txt`, then validate it:

```bash
npx @aiacta-org/ai-attribution-lint https://yourdomain.com
```

Add `--strict` to treat warnings as errors, or `--json` for machine-readable output.

## How is `ai-attribution.txt` different from `robots.txt`?

`robots.txt` controls whether a crawler may fetch URLs. `ai-attribution.txt` states which purposes (for example training, RAG, indexing) are permitted and how the content must be credited. They work together: a `robots.txt` Disallow overrides an `ai-attribution.txt` Allow-Purpose, and an `ai-attribution.txt` Disallow-Purpose restricts a purpose even when `robots.txt` allows the bot.

## How is it different from `llms.txt`?

`llms.txt` is a separate convention that gives LLMs a curated, readable summary of a site. It does not declare permissions, citation requirements or licensing. AIACTA does not replace it, and a site can publish both.

## What happens if my site has no `ai-attribution.txt`?

Defaults apply: all purposes are allowed and no citation is required. Publishing the file is how you change that.

## What is a citation webhook?

When an AI system cites your content, the provider sends a signed HTTP POST to the URL in your `Citation-Webhook` field. The [`@aiacta-org/ai-citation-sdk`](../packages/ai-citation-sdk) package verifies the signature and timestamp, handles retries and deduplication, and works in Node, Python and Go. See [Proposal 2](./proposals/proposal-2-citation-webhooks.md).

## What is a crawl manifest?

An API an AI provider exposes so a publisher can list the URLs that provider crawled, when, and for what purpose. Crawlers also send an `X-AIACTA-Crawl-Purpose` header. See [Proposal 1](./proposals/proposal-1-crawl-manifests.md) and [`@aiacta-org/crawl-manifest-client`](../packages/crawl-manifest-client).

## What is the AAC?

The AI Attribution Collective, a proposed neutral body that collects fees from AI providers and distributes them to publishers in proportion to citations. See [Proposal 5](./proposals/proposal-5-reward-framework.md) and the [governance docs](./governance/aac-governance.md).

## Is this production-ready? Do AI providers support it?

The specification is v1.0 and the code in this repository is a reference implementation. Support by individual AI providers is a matter for those providers; check with them and with the project's [Discussions](https://github.com/aiacta-org/aiacta/discussions) rather than assuming it.

## What are the compliance tiers?

Bronze (referrer headers and `ai-attribution.txt` parsing), Silver (adds the crawl manifest API and `X-AIACTA-Crawl-Purpose`), Gold (adds the citation webhook API) and Platinum (adds AAC participation and an annual audit). See [compliance-tiers.md](./compliance-tiers.md).

## How do I contribute?

Read [CONTRIBUTING.md](../CONTRIBUTING.md), which starts with a 5-minute quick start, and pick a [good first issue](https://github.com/aiacta-org/aiacta/labels/good%20first%20issue). Ask questions in [Discussions](https://github.com/aiacta-org/aiacta/discussions). Spec changes follow [GOVERNANCE.md](./governance/GOVERNANCE.md).

## How do I cite AIACTA?

Use the "Cite this repository" button on GitHub (backed by [`CITATION.cff`](../CITATION.cff)) or the citation block in the README.
