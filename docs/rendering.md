# How a screen is drawn, updated and loaded

What the apps do with a screen after the BFF sends it: the first load, what a button press changes
on the page, and the skeletons shown while data is on its way. For the calls themselves, see
[calls-and-merge.md](calls-and-merge.md). For which approach to choose when building something new,
see [decision-trees.md](decision-trees.md).

## In short

- Every reply from the BFF is a **whole screen**: layout and data together.
- The app **updates the screen it already shows**. It does not throw it away and draw a new one.
- While a reply is on its way, **skeletons cover the data**, so no one reads old values as new ones.
- Skeletons are **not written in the JSON**. They come from the components the JSON already uses.

![Screen updates](diagrams/screen-update.png)

## A button press, step by step

Pressing "Show in °C":

1. json-render runs the action the button names, `changeUnits`, filling in values such as the city
   from the screen's state.
2. The app sends the mutation to the BFF. Until the reply is in, buttons take no presses and Enter
   in a field does nothing; typing still works.
3. If there is no reply after 150 ms, skeletons cover the data. Buttons, fields and headings stay.
4. The BFF replies with a whole screen.
5. If a newer reply has already been shown, this one is dropped.
6. The screen has the same id, so the app writes the new values to json-render's state store,
   before the browser paints.
7. React compares the result with what is on the page and changes only what differs.
8. The skeletons go and the buttons work again. There is no toast when it worked: the new values
   say so. A reply can still carry a message, and the app shows it as a toast.

### Same screen, or a different one

The app gives `ScreenRenderer` the screen's id as its React `key`.

| The reply is | What happens |
| --- | --- |
| The same screen, with new data | The values change in place |
| The same screen, with a newly published layout | Elements are matched by their name in the JSON, such as `hero`. Only those added, removed or moved change |
| A different screen | The old one is removed and the new one drawn |

Before, the key also held the data, so every reply rebuilt the whole page: the person's focus was
lost, and keyboard users had to start again from the top.

### What the reply overwrites

The reply's state replaces the screen's state, including `form`. Text typed while a reply is on its
way is replaced by what the server sends.

### Focus

React keeps focus on a control that is still there. When the focused control is gone, such as
"Show in °C" after it has been pressed, `useKeepFocus` moves focus to the control now in its place,
"Show in °F". It does nothing if the person has moved focus elsewhere. This is on the web only.

## Skeletons

![First load](diagrams/first-load.png)

| When | What shows | Where the shape comes from |
| --- | --- | --- |
| First load, screen ready within 250 ms | The finished page | Not needed |
| First load, slower than that | A general skeleton, then the page | `ScreenSkeleton`, fixed in the app's code: the layout has not arrived yet |
| A button's reply, within 150 ms | The new data, with no skeleton | Not needed |
| A button's reply, slower than that | Skeletons over the data, for at least 300 ms | The layout already on the page |
| Pulling down to refresh, on mobile | The same, at once | The layout already on the page |

### Are skeletons part of the JSON?

No. A layout says nothing about loading, and its author has nothing to do.

While a screen waits, its components stay where they are and keep their size. Those that **show
data** hide what they hold and show grey bars: `Hero`, `Stat`, `ForecastCard`, `HourlyChart` and
`Alert`. Because the layout on the page decides which components there are and in what order, a
screen rearranged in the studio gets the right skeleton by itself. Nothing on the page moves.

Values in any other component, such as `Heading` or `Text`, are not covered. Use one of the
components above for data that changes.

### A new component that shows data

| App | What to do |
| --- | --- |
| Web | Add the class `ui-data` to its box |
| Mobile | Wrap it with `withSkeleton` in `ui-native/src/components/index.ts` |

### How it is built

| Part | File |
| --- | --- |
| When to show skeletons: the 150 ms delay, the 300 ms minimum, several calls at once | `packages/sdui-renderer-core/src/busy.ts` |
| Dropping a reply older than one already shown | `packages/sdui-renderer-core/src/actions.ts` |
| Which state values to write | `packages/sdui-renderer-core/src/state.ts` |
| Web: the renderer, focus, the first-load skeleton, the styles | `packages/ui-web/src/ScreenRenderer.tsx`, `useKeepFocus.ts`, `ScreenSkeleton.tsx`, `styles.css` |
| Web: the 250 ms wait, then streaming | `apps/web/app/[...path]/page.tsx` |
| Mobile: the renderer and both skeletons | `packages/ui-native/src/ScreenRenderer.tsx`, `Skeleton.tsx` |

On the web, a busy screen has `aria-busy="true"`. The old values are hidden from screen readers too,
which hear "Loading" instead. The bars do not pulse for people who ask for less motion.

## Web vitals from real visits

A layout can make a page slower or jumpier with no code change, so each visit reports its Core Web
Vitals with the screen it showed. `apps/web/src/web-vitals.tsx` uses Next.js's
`useReportWebVitals` and sends LCP, INP, CLS, FCP and TTFB as a beacon to `/api/vitals`, which
passes them to the BFF's `/vitals`. Each one carries the screen id, its rev and the path:

```json
{ "name": "LCP", "value": 812.4, "rating": "good", "screenId": "weather.home", "rev": "weather.home@v5", "path": "/weather" }
```

The BFF checks it with Zod and logs it as `web vital`. A bad publish shows as a rise for that rev.
Google's targets are for the 75th percentile of real visits: LCP 2.5 s, INP 200 ms, CLS 0.1. The
mobile app does not report vitals; React Native has no equivalent of these measures.

## Choices, and what they cost

| Choice | Why | Cost |
| --- | --- | --- |
| Skeletons instead of the last known data | Old weather under a new city's name is wrong, not just old | People wait longer to see something to read |
| A short delay before skeletons | Most replies take under 100 ms; a flash is worse than nothing | Old data stays for up to 150 ms |
| Wait 250 ms before streaming the first page | Quick pages arrive complete, and work without JavaScript | Slow pages show their skeleton 250 ms later, and need JavaScript |
| One general first-load skeleton | The layout is not known yet | It may not match the page that arrives |
| Every mutation shows skeletons | The app cannot tell which ones change data | A future "save" action would cover the page too. It would need a way to opt out |

When a call fails, the skeletons go, the previous data comes back and a toast says it did not work.
The mobile app treats no reply within 12 seconds as a failure ([mobile.md](mobile.md#when-the-bff-does-not-answer)).

## Tests

- `renderer-core.test.ts`: the delay, the minimum, overlapping calls, and replies out of order.
- `ScreenRenderer.test.tsx`, web and mobile: values change in place, focus stays, skeletons come
  and go.
- `e2e/tests/weather.spec.ts` and `mobile.spec.ts`: a slow first visit, a slow reply, and keyboard
  focus, in a real browser. The fake weather service answers slowly for any city with "slow" in
  its name.
- `e2e/tests/quality.spec.ts`: page titles, axe, screenshots, web vitals and page weight.
- `apps/bff/src/app.test.ts`: the BFF logs a good web vital and turns away anything else.
