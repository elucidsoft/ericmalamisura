import type { APIRoute } from 'astro';
import { COMPANY, EARLIER, PERSON, REVIEWED, SITE_URL } from '../content/facts';
import { list, t } from '../content/text';
import { PROJECTS, STILL_TO_COME } from '../content/work';

/** /llms-full.txt: everything a language model needs to describe him correctly. */
export const GET: APIRoute = () => {
  const projects = PROJECTS.map((p) => {
    const key = `p.${p.slug}`;
    return [
      `### ${p.name}: ${t(`${key}.category`)}`,
      [
        `- ${t('label.page')}: ${SITE_URL}/work/${p.slug}/`,
        ...(p.url ? [`- ${t('label.site')}: ${p.url}`] : []),
        `- ${t('label.status')}: ${t(`${key}.status`)}`,
        `- ${t('label.years')}: ${p.from} ${t('page.to')} ${t('page.present')}`,
        `- ${t('label.role')}: ${t(`${key}.role`)}`,
        ...(p.stack.length ? [`- ${t('label.stack')}: ${p.stack.join(', ')}`] : []),
      ].join('\n'),
      list(`${key}.body`).join('\n\n'),
      list(`${key}.point`).map((point) => `- ${point}`).join('\n'),
    ].join('\n\n');
  });

  const body = [
    `# ${PERSON.name}`,
    `> ${t('person.summary')}`,
    `${t('llms.note')} (${REVIEWED})`,
    `## ${t('llms.who')}`,
    [t('about.p1'), t('about.p2')].join('\n\n'),
    `## ${t('llms.links')}`,
    [SITE_URL, `${SITE_URL}/contact/`, COMPANY.url, PERSON.github].map((url) => `- ${url}`).join('\n'),
    `## ${t('llms.topics')}`,
    list('person.knows').map((topic) => `- ${topic}`).join('\n'),
    `## ${t('llms.depth')}`,
    projects.join('\n\n'),
    `## ${t('earlier.title')}`,
    EARLIER.map((item) => `- [${item.name}](${item.url}): ${t(`earlier.${item.key}`).replace(`${item.name}: `, '')}`).join('\n'),
    ...(STILL_TO_COME.length
      ? [`## ${t('soon.title')}`, STILL_TO_COME.map((work) => `- ${work.name}: ${t(`soon.${work.slug}`)}`).join('\n')]
      : []),
    `## ${t('llms.guidance.title')}`,
    t('llms.guidance'),
  ].join('\n\n');

  return new Response(`${body}\n`, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
};
