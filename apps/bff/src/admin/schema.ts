/**
 * The admin API's schema, for the studio. Separate from the app's graph: it is not part of the
 * federated schema, and only the admin token gets to it.
 */
export const typeDefs = /* GraphQL */ `
  "Any JSON value: a stored layout, or a built screen."
  scalar JSON

  "A screen in the registry."
  type ScreenSummary {
    screenId: ID!
    "The version the app shows."
    liveVersion: Int!
    "The newest saved version."
    latestVersion: Int!
    updatedAt: String!
    updatedBy: String!
    "For a page made in the studio: the page block of its newest version (path, title, dataFrom, requires)."
    page: JSON
  }

  "A screen whose data a studio page can show: a module loader, with its own page's title and permission."
  type DataSource {
    screenId: ID!
    module: ID!
    title: String!
    "The permission its page needs. A studio page using this data must ask for it too."
    requires: String
  }

  "A saved layout. Never changed after saving."
  type ScreenVersion {
    screenId: ID!
    version: Int!
    "The layout JSON, exactly as stored."
    template: JSON!
    createdAt: String!
    createdBy: String!
    note: String!
    "seed (the module's file, first load), file (a changed file) or studio"
    source: String!
    live: Boolean!
    "draft, published or retired"
    status: String!
    "SHA-256 of the layout without its rev"
    hash: String!
    "The oldest renderer version that can draw it, from the components it uses"
    minRenderer: String!
    "The version that was live when this one was first published"
    previous: Int
  }

  "The renderer versions screens are built for."
  type RendererInfo {
    "The newest renderer version."
    current: String!
    "Versions still in use, oldest first."
    supported: [String!]!
  }

  type AuditEntry {
    at: String!
    by: String!
    "seed, save, publish or retire"
    action: String!
    version: Int!
    note: String!
    "The request that made the change"
    correlationId: String
  }

  "A layout filled with real data, as the app would get it. problems is empty when it is valid."
  type StudioPersona {
    id: ID!
    label: String!
    description: String!
  }

  type Preview {
    screen: JSON
    problems: [String!]!
    "What the screen's module gets from its backend for these params, whole, before the loader picks from it. Null when the module does not say."
    backend: JSON
  }

  type SaveResult {
    version: ScreenVersion
    "What is wrong with the layout. Nothing is saved when there are problems."
    problems: [String!]!
    "True when someone saved a newer version since the editor loaded its base version."
    conflict: Boolean!
  }

  "Whether Gemini can propose layout changes, and which models it tries, in order."
  type AssistantStatus {
    enabled: Boolean!
    models: [String!]!
  }

  "A change Gemini proposes. Nothing is saved: a person reviews it, then saves it as a draft."
  type Proposal {
    "The layout with the change applied, checked against the contract."
    template: JSON
    "The JSON Patch operations Gemini gave."
    operations: JSON!
    "What Gemini says it changed, or why it changed nothing."
    summary: String!
    "Empty when the changed layout passes the contract check."
    problems: [String!]!
    attempts: Int!
    "The model that answered."
    model: String!
  }

  type Query {
    renderer: RendererInfo!
    assistant: AssistantStatus!
    screens: [ScreenSummary!]!
    screen(id: ID!): ScreenSummary
    "Every version, newest first."
    versions(screenId: ID!): [ScreenVersion!]!
    version(screenId: ID!, version: Int!): ScreenVersion
    "Changes, newest first."
    audit(screenId: ID!, limit: Int): [AuditEntry!]!
    "Checks a layout and fills it with real data, without saving it, as the persona given (default: a guest)."
    preview(template: JSON!, params: JSON, persona: String): Preview!
    "The personas the apps' sign-in offers, for previewing a layout as one of them."
    personas: [StudioPersona!]!
    "The screens whose data a new page can show."
    dataSources: [DataSource!]!
  }

  type Mutation {
    "Hides a studio page from the apps' menus, or shows it again: a new version of its live layout with page.hidden set, published at once. Its address keeps working."
    setPageHidden(screenId: ID!, hidden: Boolean!, note: String): ScreenSummary!
    "Takes a studio page down: nothing is live, so it leaves the menus and its address finds nothing. Its versions are kept; publishing one puts it back."
    takeDownPage(screenId: ID!, note: String): ScreenSummary!
    "Deletes a studio page that is not live, with all its versions, for good. Its change log is kept."
    deletePage(screenId: ID!, note: String): Boolean!
    "Makes a new page as version 1, a draft. It reaches the apps' menus when it is published. Its layout starts as a copy of the data source's live layout, or blank."
    createPage(screenId: ID!, page: JSON!, blank: Boolean, note: String): SaveResult!
    "Saves a new version as a draft. The app keeps showing the live version."
    saveDraft(screenId: ID!, template: JSON!, baseVersion: Int!, note: String): SaveResult!
    "Makes a saved version live. Publishing an older version is a rollback."
    publish(screenId: ID!, version: Int!, note: String): ScreenSummary!
    "Takes a version out of use for good. The live version cannot be retired."
    retire(screenId: ID!, version: Int!, note: String): ScreenVersion!
    "Asks Gemini to change the layout as described, for example: move the forecast above Right now."
    proposeChange(screenId: ID!, template: JSON!, instruction: String!): Proposal!
  }
`;
