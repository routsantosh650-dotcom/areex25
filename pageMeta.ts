// Page titles / descriptions: ONE source used by the server (seo.ts) and by the website itself (App.tsx),
// so Google never sees two different titles for the same page.

import type { CategoryMeta, HostingPlanItem, PlanCategoryKey } from './data/areexData';
import type { PageKey } from './router';

export interface PageMeta {
  title: string;
  desc: string;
  h1: string;
  path: string;
  status: number;
}

export interface PageMetaInput {
  page: PageKey;
  category?: PlanCategoryKey;
  plans: HostingPlanItem[];
  categories: CategoryMeta[];
  reviewCount: number;
  reviewAvg: number;
  founderName: string;
}

const clip = (s: string, max: number) => (s.length <= max ? s : `${s.slice(0, max - 1).trimEnd()}…`);

export function getPageMeta(i: PageMetaInput): PageMeta {
  const { page, category, plans, categories, reviewCount, reviewAvg, founderName } = i;
  const site = { founderName };
  const inr = (n: number) => `₹${n}`;
  const minOf = (keys: PlanCategoryKey[]) => {
    const prices = plans.filter((p) => keys.includes(p.category)).map((p) => p.priceInr);
    return prices.length ? Math.min(...prices) : null;
  };
  const mc = minOf(['budget', 'premium', 'exclusive']);
  const cat = categories.find((c) => c.key === category);
  const catMin = category ? minOf([category]) : null;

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
  return { title, desc, h1, path, status };
}
