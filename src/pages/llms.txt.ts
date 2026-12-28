import type { APIRoute } from 'astro';
import { COMPANY, NAMES, PERSON, REVIEWED, SITE_URL } from '../content/facts';
import { t } from '../content/text';
import { PROJECTS, STILL_TO_COME } from '../content/work';

/** /llms.txt: a short index for language models, in the llms.txt layout. */
export const GET: APIRoute = () => {
  const projects = PROJECTS.map(
    (p) => `- [${p.name}](${SITE_URL}/work/${p.slug}/): ${t(`p.${p.slug}.category`)}. ${t(`p.${p.slug}.summary`)}`,
  );
  const links: [string, string, string][] = [
    [COMPANY.name, COMPANY.url, 'llms.company'],
    [NAMES.llmsFull, `${SITE_URL}/${NAMES.llmsFull}`, 'llms.full'],
    [t('contact.ai'), `${SITE_URL}/ai/`, 'llms.facts'],
    [t('nav.home'), SITE_URL, 'llms.portfolio'],
    [t('nav.contact'), `${SITE_URL}/contact/`, 'llms.contact'],
    [NAMES.github, PERSON.github, 'llms.github'],
  ];
  const body = [
    `# ${PERSON.name}`,
    `> ${t('person.summary')}`,
    `${t('llms.note')} (${REVIEWED})`,
    `## ${t('llms.projects')}`,
    projects.join('\n'),
    ...(STILL_TO_COME.length
      ? [`## ${t('soon.title')}`, STILL_TO_COME.map((work) => `- ${work.name}: ${t(`soon.${work.slug}`)}`).join('\n')]
      : []),
    `## ${t('llms.links')}`,
    links.map(([name, url, key]) => `- [${name}](${url}): ${t(key)}`).join('\n'),
  ].join('\n\n');

  return new Response(`${body}\n`, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
};
