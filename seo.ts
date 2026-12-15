// Server-side SEO: gives every page its own title, description, canonical link, structured data
// and a plain-text copy of its content for search engines and AI crawlers that do not run JavaScript.
// Visitors never see any of this: React replaces it as soon as the page loads.

import type { CategoryMeta, HostingPlanItem, PlanCategoryKey } from './src/data/areexData';
import type { FaqItem } from './src/data/faq';
import type { PageKey } from './src/router';
import {
  PRIVACY_POLICY_ITEMS,
  REFUND_SLA_POLICY_ITEMS,
  TERMS_OF_SERVICE_ITEMS,
  WHY_AREEX_FEATURES,
} from './src/data/areexData';

const SITE = 'https://areexcloud.site';

export interface SeoReview {
  name: string;
  rating: number;
  date: string;
  text: string;
}

export interface SeoInput {
  html: string;
  page: PageKey;
  category?: PlanCategoryKey;
  plans: HostingPlanItem[];
  categories: CategoryMeta[];
  faq: FaqItem[];
  reviews: SeoReview[];
  site: { discordUrl: string; youtubeUrl: string; instagramUrl: string; founderName: string; founderQuote?: string };
}

const esc = (s: unknown) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const clip = (s: string, max: number) => (s.length <= max ? s : `${s.slice(0, max - 1).trimEnd()}…`);

const jsonLd = (obj: unknown) =>
  `<script type="application/ld+json">${JSON.stringify(obj).replace(/</g, '\\u003c')}</script>`;

const NAV: [string, string][] = [
  ['/', 'Home'],
  ['/plans', 'Plans'],
  ['/showcase', 'Panel Showcase'],
  ['/features', 'Features'],
  ['/network', 'Network'],
  ['/founder', 'Founder'],
  ['/reviews', 'Reviews'],
  ['/faq', 'FAQ'],
  ['/legal', 'Legal'],
  ['/privacy', 'Privacy Policy'],
  ['/contact', 'Contact'],
];

export function renderSeoPage(i: SeoInput): { status: number; html: string } {
  const { page, category, plans, categories, faq, reviews, site } = i;
  const inr = (n: number) => `₹${n}`;
  const minOf = (keys: PlanCategoryKey[]) => {
    const prices = plans.filter((p) => keys.includes(p.category)).map((p) => p.priceInr);
    return prices.length ? Math.min(...prices) : null;
  };
  const mc = minOf(['budget', 'premium', 'exclusive']);
  const reviewCount = reviews.length;
  const reviewAvg = reviewCount
    ? Math.round((reviews.reduce((s, r) => s + r.rating, 0) / reviewCount) * 10) / 10
    : 0;
  const cat = categories.find((c) => c.key === category);
  const catMin = category ? minOf([category]) : null;

  // ---------- title, description, heading per page ----------
  let title = 'Areex Cloud | Minecraft, Bot & VPS Hosting in India';
  let desc =
    'Minecraft server hosting, Discord bot hosting, KVM VPS and domains built in India. Automatic setup and a 24-hour refund window.';
  let h1 = 'Areex Cloud: Minecraft, Bot & VPS Hosting in India';
  let path = '/';
  let status = 200;

  switch (page) {
    case 'home':
      title = `Areex Cloud | Minecraft Server Hosting India${mc ? ` from ${inr(mc)}/mo` : ''}`;
      desc = `Minecraft server hosting in India${mc ? ` from ${inr(mc)}/mo` : ''}. Automatic setup in Mumbai, Noida or Singapore, plus bot hosting and VPS. 24-hour refund window.`;
      h1 = 'Minecraft Server Hosting in India';
      break;
    case 'plans':
      path = '/plans';
      title = 'Minecraft, Bot & VPS Hosting Plans | Areex Cloud';
      desc =
        'Compare every Areex Cloud plan: Budget, Premium and Exclusive Minecraft hosting, Discord bot hosting, KVM VPS and domains. Pay in INR with UPI, cards or net banking.';
      h1 = 'Hosting Plans';
      break;
    case 'category': {
      path = `/plans/${category}`;
      const from = catMin ? ` from ${inr(catMin)}/mo` : '';
      const names: Record<string, string> = {
        budget: `Budget Minecraft Server Hosting India${from}`,
        premium: `Premium Minecraft Server Hosting India${from}`,
        exclusive: `Exclusive Minecraft Server Hosting India${from}`,
        bot: `Discord Bot Hosting India${from}`,
        vps: `KVM VPS Hosting India${from}`,
        domain: 'Domain Registration & DNS Hosting',
      };
      h1 = names[category || ''] || cat?.name || 'Hosting Plans';
      title = `${h1} | Areex Cloud`;
      const f = catMin ? ` from ${inr(catMin)}/mo` : '';
      const descs: Record<string, string> = {
        budget: `Affordable Minecraft server hosting in India${f}. NVMe storage, panel access and automatic setup for survival SMPs and friend groups.`,
        premium: `Premium Minecraft server hosting in India${f} for modpacks and bigger communities. Fast CPUs, NVMe storage and a full game panel.`,
        exclusive: `Exclusive Minecraft server hosting in India${f} on Ryzen 9 9950X hardware for large modpacks and big communities.`,
        bot: `Discord bot hosting in India${f}. Choose Python or Node.js, upload your files in the panel and start your bot.`,
        vps: `KVM VPS hosting in India${f}. Pay in INR with UPI, cards or net banking.`,
        domain: 'Register and manage domains with DNS hosting from Areex Cloud. Pay in INR with UPI, cards or net banking.',
      };
      desc = descs[category || ''] || cat?.description || desc;
      break;
    }
    case 'showcase':
      path = '/showcase';
      title = 'Panel Showcase: Live Console, Mods & Plugins | Areex Cloud';
      desc =
        'See the Areex Cloud game panel before you buy: live console, file manager, backups and one-click mod and plugin installers.';
      h1 = 'Panel Showcase';
      break;
    case 'features':
      path = '/features';
      title = 'Features & Hardware | Areex Cloud';
      desc = 'The hardware, locations and features behind Areex Cloud Minecraft, Discord bot and VPS hosting built in India.';
      h1 = 'Features & Hardware';
      break;
    case 'network':
      path = '/network';
      title = 'Global Network: Mumbai, Noida & Singapore | Areex Cloud';
      desc =
        'Areex Cloud servers run in Mumbai, Noida and Singapore. Choose the location closest to your players for lower ping.';
      h1 = 'Global Network';
      break;
    case 'founder':
      path = '/founder';
      title = `${site.founderName} | Founder of Areex Cloud`;
      desc = `${site.founderName} is the founder of Areex Cloud, an Indian Minecraft, Discord bot and VPS hosting company.`;
      h1 = `${site.founderName}, Founder of Areex Cloud`;
      break;
    case 'reviews':
      path = '/reviews';
      title = 'Customer Reviews | Areex Cloud';
      desc = `Real customer reviews of Areex Cloud, posted in our Discord community.${
        reviewCount ? ` Average ${reviewAvg} out of 5 from ${reviewCount} reviews.` : ''
      }`;
      h1 = 'Customer Reviews';
      break;
    case 'faq':
      path = '/faq';
      title = 'FAQ: Payments, Refunds & Setup | Areex Cloud';
      desc =
        'Answers about payments, the 24-hour refund window, server locations, mods and bot hosting, and how to order with crypto, BDT or PKR.';
      h1 = 'Frequently Asked Questions';
      break;
    case 'legal':
      path = '/legal';
      title = 'Legal, Terms & Refund Policy | Areex Cloud';
      desc = 'Areex Cloud terms of service, privacy policy, community guidelines and refund policy.';
      h1 = 'Legal & Terms';
      break;
    case 'privacy':
      path = '/privacy';
      title = 'Privacy Policy & Cookie Notice | Areex Cloud';
      desc = 'How Areex Cloud collects, stores and protects your data, which cookies we use, and how to request export or erasure under the DPDP Act 2023.';
      h1 = 'Privacy Policy & Cookie Notice';
      break;
    case 'client':
      path = '/client';
      title = 'Client Area: Orders, Billing & Panel | Areex Cloud';
      desc = 'Manage your Areex Cloud servers, track orders, view 28-day billing cycles, renew plans, and open your game panel.';
      h1 = 'Areex Cloud Client Area';
      break;
    case 'contact':
      path = '/contact';
      title = 'Contact & Community | Areex Cloud';
      desc = 'Contact Areex Cloud through Discord, YouTube and Instagram, or open a support ticket.';
      h1 = 'Contact & Community';
      break;
    default:
      title = 'Page not found | Areex Cloud';
      desc = 'This page does not exist.';
      h1 = 'Page not found';
      status = 404;
  }
  title = clip(title, 70);
  desc = clip(desc, 160);
  const url = `${SITE}${path === '/' ? '/' : path}`;

  // ---------- plain-text copy of the page ----------
  const nav = `<nav>${NAV.map(([h, l]) => `<a href="${h}">${l}</a>`).join(' ')}</nav>`;
  const planItem = (p: HostingPlanItem) =>
    `<li><strong>${esc(p.name)}</strong>: ${esc(p.ram)}, ${esc(p.cpu)}, ${esc(p.storage)}, ${inr(p.priceInr)}${esc(
      p.billingPeriod
    )}</li>`;
  const categoryList = `<ul>${categories
    .map((c) => {
      const m = minOf([c.key]);
      return `<li><a href="/plans/${c.key}">${esc(c.name)}</a>: ${esc(c.headline)}. ${esc(c.description)}${
        m ? ` From ${inr(m)}/mo.` : ''
      }</li>`;
    })
    .join('')}</ul>`;
  const faqHtml = (list: FaqItem[]) =>
    list.map((f) => `<h3>${esc(f.q)}</h3><p>${esc(f.a)}</p>`).join('');

  const planRow = (p: HostingPlanItem) =>
    `<tr><td>${esc(p.name)}</td><td>${esc(p.ram)}</td><td>${esc(p.cpu)}</td><td>${esc(p.storage)}</td><td>${inr(
      p.priceInr
    )}${esc(p.billingPeriod)}</td></tr>`;
  const pricingTable = (list: HostingPlanItem[], heading: string) =>
    list.length
      ? `<h2>${esc(heading)}</h2><table><thead><tr><th>Plan</th><th>RAM</th><th>CPU</th><th>Storage</th><th>Price (INR)</th></tr></thead><tbody>${list
          .map(planRow)
          .join('')}</tbody></table>`
      : '';
  const allPricing = categories
    .map((c) => pricingTable(plans.filter((p) => p.category === c.key), `${c.name} pricing`))
    .join('');
  const whyHtml = `<h2>Why choose Areex Cloud</h2><ul>${WHY_AREEX_FEATURES.map(
    (f) => `<li><strong>${esc(f.title)}</strong>: ${esc(f.description)}</li>`
  ).join('')}</ul>`;
  const policyHtml = (heading: string, items: { title: string; detail: string }[]) =>
    `<h2>${esc(heading)}</h2>${items.map((x) => `<h3>${esc(x.title)}</h3><p>${esc(x.detail)}</p>`).join('')}`;
  const comparison =
    `<h2>Areex Cloud at a glance</h2><ul>` +
    `<li>Best for: Indian Minecraft players, SMP owners, modpack communities, Discord bot developers.</li>` +
    `<li>Minecraft hosting${mc ? ` from ${inr(mc)} per month` : ''}, paid in INR with UPI, cards or net banking.</li>` +
    `<li>Servers in Mumbai, Noida and Singapore with low ping for Indian players.</li>` +
    `<li>Instant automatic setup after payment, NVMe storage, DDoS protection and a full game panel.</li>` +
    `<li>24-hour refund window and 24/7 support on website chat and Discord.</li></ul>`;

  let body = `<h1>${esc(h1)}</h1><p>${esc(desc)}</p>`;
  const benchmarkTable =
    `<h2>Areex Cloud Performance Benchmarks (2026)</h2>` +
    `<table><thead><tr><th>Metric</th><th>Verified Result</th><th>Details</th></tr></thead><tbody>` +
    `<tr><td>Concurrent Stress Test</td><td>103 Players at 20.0 TPS</td><td>339% of 600% CPU headroom, 9.84 GiB RAM</td></tr>` +
    `<tr><td>Live Community SMP</td><td>57–60 Real Players</td><td>Void MC Lifesteal on Elite Plan</td></tr>` +
    `<tr><td>Mumbai IN-West-1 Ping</td><td>4.2 ms</td><td>Ryzen 9 9950X &amp; AMD EPYC</td></tr>` +
    `<tr><td>Noida IN-North-1 Ping</td><td>9.1 ms</td><td>Direct Indian Tier-1 peering</td></tr>` +
    `<tr><td>DDoS Protection</td><td>17.2 Tbps</td><td>CosmicGuard / Anycast L4+L7</td></tr>` +
    `<tr><td>Customer Rating</td><td>${reviewAvg} / 5.0</td><td>${reviewCount} verified Discord reviews</td></tr>` +
    `</tbody></table>`;

  if (page === 'home') {
    body +=
      `<h2>What makes Areex Cloud one of the best Minecraft server hosts in India?</h2>` +
      `<p>Founded by ${esc(site.founderName)}, Areex Cloud is an Indian high-performance Minecraft, Discord bot, and KVM VPS hosting provider running AMD Ryzen 9 9950X (5.7 GHz) and AMD EPYC nodes in Mumbai (4.2 ms), Noida (9.1 ms), and Singapore (28.4 ms). Plans start at ₹69/mo with instant Razorpay UPI setup in under 60 seconds and a 24-hour refund window.</p>` +
      `<h2>How does Areex Cloud perform under heavy player and modpack loads?</h2>` +
      `<p>Areex Cloud servers are stress-tested with 103 concurrent players holding a locked 20.0 TPS and proven on live 57–60 player Lifesteal SMPs. Every plan includes NVMe SSD storage, 17.2 Tbps DDoS protection, and our upgraded Panel v2 with 1-click Modrinth Mods, Modpacks, Datapacks, Visual server.properties, and Cardinal Review crash diagnostics.</p>` +
      benchmarkTable +
      comparison +
      `<h2>Plans &amp; Pricing in India (INR)</h2>${categoryList}${allPricing}${whyHtml}<h2>Frequently asked questions</h2>${faqHtml(faq.slice(0, 8))}` +
      `<p><a href="/reviews">Verified Reviews &amp; 103-Player Proof</a> · <a href="/showcase">Panel v2 Showcase</a> · <a href="/client">Client Area</a> · <a href="/privacy">Privacy Policy</a> · <a href="/legal">Terms of Service</a></p>`;
  } else if (page === 'plans') {
    body += `<h2>Plan categories</h2>${categoryList}${allPricing}`;
  } else if (page === 'category') {
    const list = plans.filter((p) => p.category === category);
    body += `<h2>${esc(cat?.name || 'Plans')}</h2><p>${esc(cat?.headline || '')}. ${esc(cat?.audience || '')}.</p>`;
    body += list.length ? `<ul>${list.map(planItem).join('')}</ul>${pricingTable(list, `${cat?.name || 'Plan'} price list`)}` : '';
    body += `<p><a href="/plans">See all plan categories</a></p>`;
  } else if (page === 'faq') {
    body += faqHtml(faq);
  } else if (page === 'reviews') {
    body += reviews
      .map(
        (r) =>
          `<blockquote><p>${esc(r.text)}</p><footer>${esc(r.name)}, ${esc(r.rating)} out of 5, ${esc(r.date)}</footer></blockquote>`
      )
      .join('');
  } else if (page === 'founder') {
    body +=
      `<p>${esc(site.founderName)} is the founder of Areex Cloud, an Indian hosting company for Minecraft servers, Discord bots and VPS.</p>` +
      (site.founderQuote ? `<blockquote><p>${esc(site.founderQuote)}</p><footer>${esc(site.founderName)}, Founder of Areex Cloud</footer></blockquote>` : '') +
      `<p><a href="/">Areex Cloud home</a> · <a href="/plans">Plans</a> · <a href="/contact">Contact</a></p>`;
  } else if (page === 'showcase') {
    body +=
      `<p>The Areex Cloud game panel gives every customer a live console, file manager, scheduled backups, one-click mod and plugin installers, and SFTP access. ` +
      `The same email and password work on the website and on the panel at panel.areexcloud.site.</p>` +
      `<p>We stress-tested a server with 60 players online and publish the console and in-game proof on this page.</p>` +
      allPricing +
      `<p><a href="/plans">Compare all plans</a> · <a href="/faq">Read the FAQ</a></p>`;
  } else if (page === 'features') {
    body += whyHtml + allPricing;
  } else if (page === 'legal') {
    body +=
      policyHtml('Terms of Service', TERMS_OF_SERVICE_ITEMS) +
      policyHtml('Privacy Policy', PRIVACY_POLICY_ITEMS) +
      policyHtml('Refund Policy', REFUND_SLA_POLICY_ITEMS);
  } else if (page === 'privacy') {
    body +=
      policyHtml('Privacy Policy', PRIVACY_POLICY_ITEMS) +
      `<h2>Cookie notice</h2><p>Areex Cloud uses only essential cookies and browser local storage to keep you signed in and to remember your currency and cart. We do not use advertising or cross-site tracking cookies and we never sell your data.</p>` +
      `<h2>Contact for privacy requests</h2><p>To export or erase your data, open a support ticket from the website chat or on our <a href="${esc(
        site.discordUrl
      )}">Discord</a>.</p>`;
  } else if (page === 'network') {
    body +=
      `<p>Server locations: Mumbai, Noida and Singapore. Choose the location closest to your players at checkout for the lowest ping. ` +
      `Indian players get low latency from Mumbai and Noida, while Singapore suits players across South-East Asia.</p>` +
      allPricing;
  } else if (page === 'contact') {
    body += `<ul><li><a href="${esc(site.discordUrl)}">Discord</a></li><li><a href="${esc(site.youtubeUrl)}">YouTube</a></li><li><a href="${esc(site.instagramUrl)}">Instagram</a></li></ul>`;
  }
  const content =
    `<div id="seo-content" style="position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0">` +
    `<header>${nav}</header><main>${body}</main></div>`;

  // ---------- structured data ----------
  const offerFor = (p: HostingPlanItem) => ({
    '@type': 'Product',
    image: `${SITE}/og-image.png`,
    name: `${p.name} (${categories.find((c) => c.key === p.category)?.name || 'Hosting'})`,
    description: clip(`${p.tagline}. ${p.ram} RAM, ${p.cpu}, ${p.storage}.`, 300),
    brand: { '@type': 'Brand', name: 'Areex Cloud' },
    category: 'Web hosting',
    offers: {
      '@type': 'Offer',
      price: p.priceInr,
      priceCurrency: 'INR',
      availability: 'https://schema.org/InStock',
      url: `${SITE}/plans/${p.category}`,
      seller: { '@type': 'Organization', name: 'Areex Cloud' },
      hasMerchantReturnPolicy: {
        '@type': 'MerchantReturnPolicy',
        applicableCountry: 'IN',
        returnPolicyCategory: 'https://schema.org/MerchantReturnFiniteReturnWindow',
        merchantReturnDays: 1,
        returnMethod: 'https://schema.org/ReturnByMail',
        returnFees: 'https://schema.org/FreeReturn',
      },
      shippingDetails: {
        '@type': 'OfferShippingDetails',
        shippingRate: { '@type': 'MonetaryAmount', value: 0, currency: 'INR' },
        shippingDestination: { '@type': 'DefinedRegion', addressCountry: 'IN' },
        deliveryTime: {
          '@type': 'ShippingDeliveryTime',
          handlingTime: { '@type': 'QuantitativeValue', minValue: 0, maxValue: 0, unitCode: 'DAY' },
          transitTime: { '@type': 'QuantitativeValue', minValue: 0, maxValue: 0, unitCode: 'DAY' },
        },
      },
    },
  });
  const ld: string[] = [
    jsonLd({
      '@context': 'https://schema.org',
      '@type': 'Organization',
      '@id': `${SITE}/#organization`,
      name: 'Areex Cloud',
      alternateName: ['AreexCloud', 'Areex Hosting'],
      url: SITE,
      logo: `${SITE}/icon-512.png`,
      image: `${SITE}/og-image.png`,
      description:
        'Areex Cloud is an Indian hosting company offering affordable Minecraft server hosting, Discord bot hosting, KVM VPS and domains with automatic setup and a 24-hour refund window.',
      slogan: 'Affordable, high-performance Minecraft hosting made in India',
      foundingLocation: { '@type': 'Place', name: 'India' },
      areaServed: [{ '@type': 'Country', name: 'India' }, { '@type': 'Place', name: 'Worldwide' }],
      knowsAbout: ['Minecraft server hosting', 'Discord bot hosting', 'KVM VPS', 'Game server hosting', 'Pterodactyl panel'],
      founder: { '@type': 'Person', name: site.founderName },
      contactPoint: [{ '@type': 'ContactPoint', contactType: 'customer support', url: `${SITE}/contact` }],
      sameAs: [site.discordUrl, site.youtubeUrl, site.instagramUrl],
    }),
    jsonLd({
      '@context': 'https://schema.org',
      '@type': 'WebPage',
      '@id': `${url}#webpage`,
      url,
      name: title,
      description: desc,
      inLanguage: 'en-IN',
      dateModified: '2026-12-13',
      isPartOf: { '@id': `${SITE}/#website` },
      about: { '@id': `${SITE}/#organization` },
    }),
  ];
  if (page !== 'home' && status === 200) {
    ld.push(
      jsonLd({
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE}/` },
          { '@type': 'ListItem', position: 2, name: h1, item: url },
        ],
      })
    );
  }
  if (page === 'home') {
    ld.push(
      jsonLd({
        '@context': 'https://schema.org',
        '@type': 'WebSite',
        '@id': `${SITE}/#website`,
        name: 'Areex Cloud',
        alternateName: 'Areex Cloud Minecraft Hosting',
        url: SITE,
        inLanguage: 'en-IN',
        publisher: { '@id': `${SITE}/#organization` },
      })
    );
  }
  if (page === 'home' || page === 'plans' || page === 'showcase') {
    ld.push(
      jsonLd({
        '@context': 'https://schema.org',
        '@type': 'ItemList',
        name: 'Areex Cloud hosting plans',
        itemListElement: plans.slice(0, 30).map((p, n) => ({ '@type': 'ListItem', position: n + 1, item: offerFor(p) })),
      })
    );
  }
  if (page === 'category') {
    ld.push(
      jsonLd({
        '@context': 'https://schema.org',
        '@type': 'ItemList',
        name: cat?.name || 'Hosting plans',
        itemListElement: plans
          .filter((p) => p.category === category)
          .map((p, n) => ({ '@type': 'ListItem', position: n + 1, item: offerFor(p) })),
      })
    );
  }
  if (page === 'founder') {
    ld.push(
      jsonLd({
        '@context': 'https://schema.org',
        '@type': 'Person',
        name: site.founderName,
        jobTitle: 'Founder',
        url: `${SITE}/founder`,
        worksFor: { '@type': 'Organization', name: 'Areex Cloud', url: SITE },
      })
    );
  }
  if (page === 'home' || page === 'reviews') {
    if (reviewCount > 0) {
      ld.push(
        jsonLd({
          '@context': 'https://schema.org',
          '@type': 'SoftwareApplication',
          name: 'Areex Cloud Game & Server Hosting Platform',
          applicationCategory: 'GameApplication',
          operatingSystem: 'Web',
          offers: { '@type': 'Offer', price: mc || 69, priceCurrency: 'INR' },
          provider: { '@id': `${SITE}/#organization` },
          areaServed: [{ '@type': 'Country', name: 'India' }, { '@type': 'Place', name: 'Asia-Pacific' }],
          aggregateRating: {
            '@type': 'AggregateRating',
            ratingValue: reviewAvg,
            bestRating: 5,
            worstRating: 1,
            ratingCount: reviewCount,
          },
          review: reviews.slice(0, 6).map((r) => ({
            '@type': 'Review',
            author: { '@type': 'Person', name: r.name },
            datePublished: r.date,
            reviewBody: clip(r.text, 350),
            reviewRating: { '@type': 'Rating', ratingValue: r.rating, bestRating: 5, worstRating: 1 },
          })),
        })
      );
    }
  }
  if (page === 'faq' || page === 'home') {
    ld.push(
      jsonLd({
        '@context': 'https://schema.org',
        '@type': 'FAQPage',
        mainEntity: (page === 'home' ? faq.slice(0, 8) : faq).map((f) => ({
          '@type': 'Question',
          name: f.q,
          acceptedAnswer: { '@type': 'Answer', text: f.a },
        })),
      })
    );
  }
  if (page === 'category' && cat) {
    ld.push(
      jsonLd({
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE}/` },
          { '@type': 'ListItem', position: 2, name: 'Plans', item: `${SITE}/plans` },
          { '@type': 'ListItem', position: 3, name: cat.name, item: url },
        ],
      })
    );
  }

  // ---------- put it into index.html ----------
  let html = i.html;
  const setMeta = (attr: 'name' | 'property', key: string, value: string) => {
    const tag = `<meta ${attr}="${key}" content="${esc(value)}" />`;
    const re = new RegExp(`<meta ${attr}="${key}" content="[^"]*"\\s*/?>`);
    html = re.test(html) ? html.replace(re, () => tag) : html.replace('</head>', () => `${tag}\n  </head>`);
  };
  html = html.replace(/<title>[\s\S]*?<\/title>/, () => `<title>${esc(title)}</title>`);
  setMeta('name', 'description', desc);
  setMeta('property', 'og:title', title);
  setMeta('property', 'og:description', desc);
  setMeta('property', 'og:url', url);
  setMeta('name', 'twitter:title', title);
  setMeta('name', 'twitter:description', desc);

  setMeta('property', 'og:locale', 'en_IN');
  const extraHead = [
    status === 404
      ? '<meta name="robots" content="noindex" />'
      : `<meta name="robots" content="index,follow,max-image-preview:large,max-snippet:-1,max-video-preview:-1" />\n    <link rel="canonical" href="${esc(url)}" />\n    <link rel="alternate" hreflang="en-in" href="${esc(url)}" />\n    <link rel="alternate" hreflang="x-default" href="${esc(url)}" />`,
    ...ld,
  ].join('\n    ');
  html = html.replace('</head>', () => `    ${extraHead}\n  </head>`);
  html = html.replace('<div id="root"></div>', () => `<div id="root">${content}</div>`);

  return { status, html };
}
