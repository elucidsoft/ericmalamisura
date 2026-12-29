/**
 * Real code to show on a project's page, quoted from what its repository
 * publishes, with lines that add nothing here left out.
 */
export interface Sample {
  code: string;
  /** Where it can be read. */
  from: string;
  /** Copy key prefix for what stands around it: .title, .intro and .provenance. */
  text: string;
  /** Copy key of the words on the link to it. */
  link: string;
}

/** A sample from a public repository, its words kept with its project's. */
const published = (slug: string, from: string, code: string): Sample => ({ code, from, text: `p.${slug}.code`, link: 'code.github' });

export const SAMPLES = {
  cloudlayer: published(
    'cloudlayer-io',
    'https://github.com/cloudlayerio/cloudlayerio-js',
    `import { CloudLayer } from "@cloudlayerio/sdk";

const client = new CloudLayer({
  apiKey: process.env.CLOUDLAYER_API_KEY!,
  apiVersion: "v2",
});

const result = await client.urlToPdf({
  url: "https://example.com",
  format: "a4",
  margin: { top: "20px", bottom: "20px" },
});

const job = result.data;
const pdfBuffer = await client.downloadJobResult(job);`,
  ),
  warpkit: published(
    'warpkit',
    'https://github.com/upstat-io/warpkit',
    `export const routes = createStateRoutes<AppState>({
  unauthenticated: {
    routes: [
      createRoute({
        path: '/login',
        component: () => import('./pages/Login.svelte')
      })
    ],
    default: '/login'
  },
  authenticated: {
    routes: [
      createRoute({
        path: '/dashboard',
        component: () => import('./pages/Dashboard.svelte')
      })
    ],
    default: '/dashboard'
  }
});

warpkit.setState('authenticated');`,
  ),
  orijs: published(
    'orijs',
    'https://github.com/upstat-io/orijs',
    `class UsersController implements OriController {
  constructor(private users: UserService) {}

  configure(r: RouteBuilder) {
    r.get('/', () => this.users.findAll())
      .get('/:id', (ctx) => this.users.findById(ctx.params.id), {
        params: Params.uuid('id')
      });
  }
}

Ori.create()
  .provider(UserService)
  .controller('/users', UsersController, [UserService])
  .listen(3000);`,
  ),
  oriTerm: published(
    'ori-term',
    'https://github.com/upstat-io/ori-term/tree/HEAD/extensions/attention',
    `ori.on("pane.notified", function(e) ask(e.pane, "notification") end)
ori.on("pane.rang", function(e) ask(e.pane, "bell") end)
ori.on("pane.focused", function(e) forget(e.pane) end)

ori.command({ id = "attention.next", run = function()
    while waiting[1] do
        local pane = waiting[1].pane
        forget(pane)
        if pcall(ori.pane.show, { pane = pane }) then return end
    end
end })`,
  ),
  ori: {
    code: `fn combine(a: i32, b: i32, c: i32, d: i32) -> i32 {
    a * b + c * d
}

mov  r8d, edx    // c
mov  r9d, ecx    // d
imul edi, esi    // a * b
imul r8d, r9d    // c * d
add  edi, r8d    // a * b + c * d
mov  eax, edi
ret`,
    from: 'https://ori-lang.com/',
    text: 'code',
    link: 'code.link',
  },
} satisfies Record<string, Sample>;
