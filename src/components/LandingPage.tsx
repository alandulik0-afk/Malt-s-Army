import { ArrowRight, Check, Copy, Lock, Shield, Users } from 'lucide-react';
import { useState } from 'react';
import { useApp } from '../context/AppContext';
import { formatShortDate, SITE_ASSETS } from '../lib/constants';
import { PWAInstallButton } from './PWAInstallButton';
import { RoleTag } from './RoleTag';

export function LandingPage() {
  const { siteData, user, navigate, openAuthModal, notify } = useApp();
  const [copiedIp, setCopiedIp] = useState(false);

  const site = siteData?.site;
  const homePage = siteData?.pages?.home;
  const aboutPage = siteData?.pages?.about;
  const eventPage = siteData?.pages?.event;
  const rulesPage = siteData?.pages?.rules;
  const roles = siteData?.roles || [];
  const announcements = siteData?.announcements || [];

  const serverAddress = site?.serverAddress || 'https://discord.gg/DHyrRgkmUt';
  const isUrlAddress = /^https?:\/\//i.test(serverAddress);
  const displayServerAddress = serverAddress.replace(/^https?:\/\//i, '');
  const copyServerIp = async () => {
    try {
      await navigator.clipboard.writeText(serverAddress);
      setCopiedIp(true);
      notify(`Copied server address: ${serverAddress}`, 'success');
      window.setTimeout(() => setCopiedIp(false), 2000);
    } catch {
      notify(serverAddress, 'info');
    }
  };

  const ruleLines = (rulesPage?.body || '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  return (
    <div className="min-h-screen flex flex-col">
      {site?.maintenanceBanner && (
        <div className="bg-[#2a1433] border-b border-[#F472B6]/30 px-5 py-2.5 text-center text-sm text-[#F9A8D4]">
          {site.maintenanceBanner}
        </div>
      )}

      {/* Hero Section */}
      <section className="relative overflow-hidden border-b border-[#261e34]">
        <div className="absolute inset-0">
          <img
            src={site?.heroImage || SITE_ASSETS.heroCitadel}
            alt="Malt's Army Obsidian Citadel"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover object-center opacity-55"
          />
          <div
            className="absolute inset-0 bg-gradient-to-b from-[#09070D]/80 via-[#09070D]/65 to-[#09070D]"
            aria-hidden="true"
          />
          <div
            className="absolute inset-0 bg-gradient-to-r from-[#09070D] via-[#09070D]/65 to-transparent"
            aria-hidden="true"
          />
          <div className="absolute inset-0 voxel-grid-bg opacity-40" aria-hidden="true" />
        </div>

        <div className="relative max-w-7xl mx-auto px-5 sm:px-8 pt-16 pb-20 lg:pt-24 lg:pb-28">
          <div className="grid lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            <div className="lg:col-span-7 max-w-2xl">
              <p className="text-xs font-medium tracking-wide text-[#F472B6] mb-4">
                {site?.tagline || 'Obsidian Citadel · Minecraft Community'}
              </p>
              <h1 className="font-display text-4xl sm:text-5xl lg:text-[3.75rem] font-bold leading-[1.06] tracking-tight text-[#F3EEF9] text-balance">
                {homePage?.title || 'Forged in obsidian. Built by the squad.'}
              </h1>
              <p className="mt-6 text-base sm:text-lg text-[#b9adc9] leading-relaxed max-w-xl">
                {homePage?.subtitle ||
                  "Malt's Army is a curated Minecraft community led by Alan and Malt. Sign in with your saved account or create one to claim your seat inside the citadel."}
              </p>

            <div className="mt-9 flex flex-wrap items-center gap-3.5">
              {user ? (
                <button
                  type="button"
                  onClick={() => navigate('members')}
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-[#A855F7] hover:bg-[#9333EA] text-white font-semibold text-sm transition-colors cursor-pointer whitespace-nowrap"
                >
                  <span>Open Member Area</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => openAuthModal('login')}
                    className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-[#A855F7] hover:bg-[#9333EA] text-white font-semibold text-sm transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <span>Sign In</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => openAuthModal('register')}
                    className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-[#110d18]/90 border border-[#392c4e] hover:border-[#A855F7] text-[#F3EEF9] font-medium text-sm transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <span>Create Account</span>
                  </button>
                </>
              )}

              <PWAInstallButton variant="primary" />

              <div className="inline-flex items-center rounded-lg bg-[#110d18]/90 border border-[#392c4e] overflow-hidden">
                {isUrlAddress ? (
                  <a
                    href={serverAddress}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-4 py-3 text-[#F3EEF9] hover:text-[#F472B6] text-sm font-mono-tabular transition-colors whitespace-nowrap"
                  >
                    {displayServerAddress}
                  </a>
                ) : (
                  <span className="px-4 py-3 text-[#F3EEF9] text-sm font-mono-tabular whitespace-nowrap">
                    {displayServerAddress}
                  </span>
                )}
                <button
                  type="button"
                  onClick={copyServerIp}
                  aria-label="Copy server address"
                  title="Copy server address"
                  className="px-3 py-3 border-l border-[#261e34] hover:bg-[#181222] transition-colors cursor-pointer"
                >
                  {copiedIp ? (
                    <Check className="w-4 h-4 text-[#F472B6]" />
                  ) : (
                    <Copy className="w-4 h-4 text-[#847798]" />
                  )}
                </button>
              </div>
            </div>
            </div>

            <div className="lg:col-span-5 flex justify-center lg:justify-end">
              <div className="w-full max-w-md rounded-2xl overflow-hidden border-2 border-[#A855F7]/60 shadow-[0_18px_56px_rgba(0,0,0,0.65),0_0_40px_rgba(244,114,182,0.25)] bg-[#0d0a13]">
                <img
                  src="/src/assets/images/malts_army_logo_1798807343231.jpg"
                  alt="Malt's Army official logo"
                  referrerPolicy="no-referrer"
                  className="w-full h-auto object-cover"
                />
              </div>
            </div>
          </div>

          {/* Full-width factual summary strip */}
          <div className="mt-16 pt-8 border-t border-[#261e34]/90 grid grid-cols-2 lg:grid-cols-4 gap-6 sm:gap-8">
            <div>
              <p className="text-xs text-[#847798]">Active Members</p>
              <p className="mt-1 font-mono-tabular text-2xl font-semibold text-[#F3EEF9]">
                {siteData?.stats.activeMembers ?? 0}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#847798]">Pending Applications</p>
              <p className="mt-1 font-mono-tabular text-2xl font-semibold text-[#F472B6]">
                {siteData?.stats.pendingApplications ?? 0}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#847798]">Realm Version</p>
              <p className="mt-1 text-base font-semibold text-[#F3EEF9] pt-1">
                {site?.minecraftVersion || 'Java & Bedrock · 1.21+'}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#847798]">Entry Process</p>
              <p className="mt-1 text-base font-semibold text-[#F3EEF9] pt-1">
                {site?.registrationOpen === false ? 'Registration Paused' : 'Instant Member + Verify'}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Section 2: Community Sanctuary Split */}
      <section id="community" className="max-w-7xl mx-auto px-5 sm:px-8 py-20 lg:py-24 w-full">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-between">
            <div>
              <p className="text-xs font-medium text-[#C084FC] mb-3">01. Inside the Citadel</p>
              <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#F3EEF9] text-balance">
                {aboutPage?.title || 'A vetted sanctuary for builders, raiders, and strategists'}
              </h2>
              <p className="mt-5 text-[#b9adc9] leading-relaxed">
                {aboutPage?.body ||
                  "From mega-builds in the central courtyard to weekend arena tournaments, Malt's Army brings reliable players together under clear leadership, custom roles, and transparent community rules."}
              </p>
            </div>

            <div className="mt-10 grid grid-cols-1 sm:grid-cols-2 gap-6 pt-8 border-t border-[#261e34]">
              <div>
                <h3 className="font-display text-base font-semibold text-[#F3EEF9]">
                  Verified Entry
                </h3>
                <p className="mt-1.5 text-sm text-[#847798] leading-relaxed">
                  Every recruit submits an application with their Discord username. Accounts activate only after manual Owner approval.
                </p>
              </div>
              <div>
                <h3 className="font-display text-base font-semibold text-[#F3EEF9]">
                  Structured Leadership
                </h3>
                <p className="mt-1.5 text-sm text-[#847798] leading-relaxed">
                  Community roles and moderation permissions are managed separately through one protected Owner Panel.
                </p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="relative h-full min-h-[280px] rounded-xl overflow-hidden border border-[#261e34] bg-[#110d18]">
              <img
                src={site?.communityImage || SITE_ASSETS.communityFortress}
                alt="Sanctuary Courtyard"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <div
                className="absolute inset-0 bg-gradient-to-t from-[#09070D]/80 via-transparent to-transparent"
                aria-hidden="true"
              />
              <div className="absolute bottom-5 left-5 right-5 flex items-center justify-between gap-4 text-xs text-[#F3EEF9]">
                <span>Central Sanctuary District</span>
                <span className="text-[#b9adc9] font-mono-tabular">{displayServerAddress}</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Section 3: How Joining Works & Leadership */}
      <section className="border-y border-[#261e34] bg-[#110d18]/60">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 py-20 lg:py-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12">
            <div className="lg:col-span-5">
              <p className="text-xs font-medium text-[#F472B6] mb-3">02. Leadership & Standards</p>
              <h2 className="font-display text-3xl font-bold tracking-tight text-[#F3EEF9] text-balance">
                Led by Alan & Malt
              </h2>
              <p className="mt-4 text-sm text-[#b9adc9] leading-relaxed">
                Two Owners oversee membership reviews, custom roles, realm events, and site security. No automated signups, no Discord OAuth — just direct accountability.
              </p>

              <div className="mt-8 space-y-4">
                {(() => {
                  const liveOwners = siteData?.owners || [];
                  if (liveOwners.length === 0) {
                    return (
                      <>
                        <button
                          type="button"
                          onClick={() => navigate('owner')}
                          className="w-full text-left flex items-center gap-4 p-4 rounded-xl bg-[#0d0a13] hover:bg-[#181222] border border-[#261e34] hover:border-[#392c4e] transition-colors cursor-pointer"
                        >
                          <img
                            src={SITE_ASSETS.avatarAlan}
                            alt="Alan"
                            referrerPolicy="no-referrer"
                            className="w-12 h-12 rounded-md object-cover border border-[#392c4e] shrink-0"
                          />
                          <div className="min-w-0">
                            <p className="font-display font-semibold text-[#F3EEF9]">Alan</p>
                            <p className="text-xs text-[#F472B6]">Primary Owner · Founding Administration</p>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => navigate('owner')}
                          className="w-full text-left flex items-center gap-4 p-4 rounded-xl bg-[#0d0a13] hover:bg-[#181222] border border-[#261e34] hover:border-[#392c4e] transition-colors cursor-pointer"
                        >
                          <img
                            src={SITE_ASSETS.avatarMalt}
                            alt="Malt"
                            referrerPolicy="no-referrer"
                            className="w-12 h-12 rounded-md object-cover border border-[#392c4e] shrink-0"
                          />
                          <div className="min-w-0">
                            <p className="font-display font-semibold text-[#F3EEF9]">Malt</p>
                            <p className="text-xs text-[#C084FC]">Community Co-Owner · Events &amp; Strategy</p>
                          </div>
                        </button>
                      </>
                    );
                  }

                  return (
                    <>
                      {liveOwners.map((owner) => (
                        <button
                          key={owner.id}
                          type="button"
                          onClick={() => navigate('owner')}
                          className="w-full text-left flex items-center gap-4 p-4 rounded-xl bg-[#0d0a13] hover:bg-[#181222] border border-[#261e34] hover:border-[#392c4e] transition-colors cursor-pointer"
                        >
                          <img
                            src={owner.avatarUrl || (owner.isPrimaryOwner ? SITE_ASSETS.avatarAlan : SITE_ASSETS.avatarMalt)}
                            alt={owner.displayName}
                            referrerPolicy="no-referrer"
                            className="w-12 h-12 rounded-md object-cover border border-[#392c4e] shrink-0"
                          />
                          <div className="min-w-0">
                            <p className="font-display font-semibold text-[#F3EEF9] truncate">
                              {owner.displayName}
                            </p>
                            <p className={`text-xs ${owner.isPrimaryOwner ? 'text-[#F472B6]' : 'text-[#C084FC]'}`}>
                              {owner.isPrimaryOwner ? 'Primary Owner' : 'Owner'} · @{owner.username}
                            </p>
                          </div>
                        </button>
                      ))}
                      {liveOwners.length === 1 && (
                        <button
                          type="button"
                          onClick={() => navigate('owner')}
                          className="w-full text-left flex items-center gap-4 p-4 rounded-xl bg-[#0d0a13] hover:bg-[#181222] border border-[#261e34] hover:border-[#392c4e] transition-colors cursor-pointer"
                        >
                          <img
                            src={SITE_ASSETS.avatarMalt}
                            alt="Malt"
                            referrerPolicy="no-referrer"
                            className="w-12 h-12 rounded-md object-cover border border-[#392c4e] opacity-80 shrink-0"
                          />
                          <div className="min-w-0">
                            <p className="font-display font-semibold text-[#F3EEF9]">Malt</p>
                            <p className="text-xs text-[#847798]">Awaiting manual Owner role assignment</p>
                          </div>
                        </button>
                      )}
                    </>
                  );
                })()}
              </div>
            </div>

            <div className="lg:col-span-7 flex flex-col justify-center">
              <h3 className="font-display text-xl font-semibold text-[#F3EEF9] mb-6">
                {rulesPage?.title || 'Community Standards'}
              </h3>
              <div className="divide-y divide-[#261e34] border-y border-[#261e34]">
                {(ruleLines.length > 0
                  ? ruleLines
                  : [
                      '1. Respect every member and staff decision.',
                      '2. No griefing, stealing, or unauthorized exploits.',
                      '3. Keep your Discord username accurate in your profile.',
                      '4. Roles are earned through trust and assigned by leadership only.',
                    ]
                ).map((rule, idx) => (
                  <div key={idx} className="py-4 flex items-start gap-4">
                    <span className="font-mono-tabular text-xs text-[#F472B6] mt-0.5 shrink-0">
                      0{idx + 1}
                    </span>
                    <p className="text-sm text-[#b9adc9] leading-relaxed">
                      {rule.replace(/^\d+\.\s*/, '')}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Section 4: Events (managed by Malt) */}
      <section id="events" className="max-w-7xl mx-auto px-5 sm:px-8 py-20 lg:py-24 w-full space-y-6">
        {(() => {
          const liveEvents = siteData?.events || [];
          const featuredEvent = liveEvents.find((e) => e.is_featured === 1) || liveEvents[0];
          const otherEvents = featuredEvent
            ? liveEvents.filter((e) => e.id !== featuredEvent.id)
            : [];

          return (
            <>
              <div className="relative rounded-xl overflow-hidden border border-[#261e34] bg-[#110d18]">
                <img
                  src={featuredEvent?.image_url || site?.eventImage || SITE_ASSETS.eventArena}
                  alt={featuredEvent?.title || 'Malt\'s Army Events'}
                  referrerPolicy="no-referrer"
                  className="w-full h-[320px] sm:h-[380px] object-cover opacity-75"
                />
                <div
                  className="absolute inset-0 bg-gradient-to-t from-[#09070D] via-[#09070D]/60 to-transparent"
                  aria-hidden="true"
                />
                <div className="absolute bottom-0 left-0 right-0 p-6 sm:p-10 flex flex-col sm:flex-row sm:items-end justify-between gap-6">
                  <div className="max-w-xl">
                    <p className="text-xs font-medium text-[#F472B6] mb-2">
                      {featuredEvent
                        ? [featuredEvent.event_date, featuredEvent.location].filter(Boolean).join(' · ') || 'Upcoming Event'
                        : 'Events · Managed by Malt'}
                    </p>
                    <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#F3EEF9] text-balance">
                      {featuredEvent?.title || eventPage?.title || 'Upcoming Community Events'}
                    </h2>
                    <p className="mt-2.5 text-sm text-[#b9adc9] leading-relaxed">
                      {featuredEvent
                        ? featuredEvent.description
                        : 'Community events, schedules, and arena tournaments are posted and managed by Malt inside the Owner Panel.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => (user ? (user.isOwner ? navigate('owner') : navigate('members')) : openAuthModal('login'))}
                    className="px-5 py-2.5 rounded-lg bg-[#F472B6] hover:bg-[#EC4899] text-[#09070D] font-semibold text-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {featuredEvent ? (user ? 'View Event Feed' : 'Sign In to Compete') : user?.isOwner ? 'Manage Events' : 'Sign In'}
                  </button>
                </div>
              </div>

              {otherEvents.length > 0 && (
                <div className="divide-y divide-[#261e34] border-y border-[#261e34]">
                  {otherEvents.map((ev) => (
                    <div key={ev.id} className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-display font-semibold text-[#F3EEF9]">{ev.title}</p>
                        {ev.description && (
                          <p className="text-xs text-[#b9adc9] mt-0.5 line-clamp-2">{ev.description}</p>
                        )}
                      </div>
                      <p className="text-xs font-mono-tabular text-[#847798] whitespace-nowrap shrink-0">
                        {[ev.event_date, ev.location].filter(Boolean).join(' · ') || formatShortDate(ev.created_at)}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </>
          );
        })()}
      </section>

      {/* Section 5: Roles & Recent Announcements */}
      <section id="roles" className="max-w-7xl mx-auto px-5 sm:px-8 pb-20 lg:pb-24 w-full">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12">
          <div className="lg:col-span-5">
            <p className="text-xs font-medium text-[#C084FC] mb-3">03. Community Roles</p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#F3EEF9]">
              Ranks inside the army
            </h2>
            <p className="mt-3 text-sm text-[#847798] leading-relaxed">
              Roles and role colors are created and managed by Malt inside the Owner Panel. Members cannot assign roles to themselves.
            </p>
            <div className="mt-6 divide-y divide-[#261e34] border-y border-[#261e34]">
              {roles.map((r) => (
                <div key={r.id} className="py-3.5 flex items-start justify-between gap-4">
                  <div>
                    <RoleTag name={r.name} color={r.color} />
                    <p className="mt-1 text-xs text-[#847798] leading-snug">{r.description}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-7">
            <div className="flex items-baseline justify-between mb-6">
              <div>
                <p className="text-xs font-medium text-[#F472B6] mb-3">04. Announcements</p>
                <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#F3EEF9]">
                  Latest dispatches
                </h2>
              </div>
              {user && (
                <button
                  type="button"
                  onClick={() => navigate('members')}
                  className="text-xs font-medium text-[#C084FC] hover:text-[#F472B6] transition-colors cursor-pointer"
                >
                  Open full feed
                </button>
              )}
            </div>

            <div className="divide-y divide-[#261e34] border-y border-[#261e34]">
              {announcements.length === 0 ? (
                <p className="py-8 text-sm text-[#847798]">No announcements published yet.</p>
              ) : (
                announcements.slice(0, 4).map((ann) => (
                  <article key={ann.id} className="py-5">
                    <div className="flex items-center gap-2 text-xs text-[#847798]">
                      <span className="text-[#C084FC]">{ann.category}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular">{formatShortDate(ann.created_at)}</span>
                      {ann.is_pinned === 1 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-[#F472B6]">Pinned</span>
                        </>
                      )}
                    </div>
                    <h3 className="mt-1.5 font-display text-lg font-semibold text-[#F3EEF9]">
                      {ann.title}
                    </h3>
                    <p className="mt-1.5 text-sm text-[#b9adc9] leading-relaxed">{ann.body}</p>
                  </article>
                ))
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Section 5b: Community Fan Art Showcase */}
      <section id="fan-art" className="max-w-7xl mx-auto px-5 sm:px-8 pb-20 w-full">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
          <div>
            <p className="text-xs font-medium text-[#F472B6] mb-2">04.5. Fan Art</p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#F3EEF9]">
              Community Fan Art
            </h2>
          </div>
          <button
            type="button"
            onClick={() => (user ? navigate('members') : openAuthModal('login'))}
            className="text-xs font-medium text-[#C084FC] hover:text-[#F472B6] transition-colors whitespace-nowrap cursor-pointer"
          >
            {user ? 'Open Fan Art Gallery' : 'Sign in to post Fan Art'}
          </button>
        </div>

        {(siteData?.fanArt || []).length === 0 ? (
          <div className="rounded-xl bg-[#110d18] border border-[#261e34] px-6 py-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <p className="text-sm text-[#b9adc9]">
              Share your Malt&apos;s Army drawings, voxel builds, and Minecraft renders inside the Fan Art gallery.
            </p>
            <button
              type="button"
              onClick={() => (user ? navigate('members') : openAuthModal('login'))}
              className="px-4 py-2 rounded-lg border border-[#392c4e] hover:border-[#F472B6] text-xs font-medium text-[#F3EEF9] whitespace-nowrap cursor-pointer"
            >
              Post First Fan Art
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {(siteData?.fanArt || []).slice(0, 6).map((art) => (
              <div
                key={art.id}
                className="rounded-xl overflow-hidden bg-[#110d18] border border-[#261e34]"
              >
                <img
                  src={art.imageUrl}
                  alt={art.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-48 object-cover"
                />
                <div className="p-4 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-display font-semibold text-sm text-[#F3EEF9] truncate">{art.title}</p>
                    <p className="text-xs text-[#847798] truncate">By {art.displayName}</p>
                  </div>
                  <span className="text-xs font-mono-tabular text-[#F472B6] shrink-0">
                    ♥ {art.likeCount}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Section 6: Contact & Support (managed by Alan) */}
      <section id="support" className="border-t border-[#261e34] bg-[#0d0a13]">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 py-16">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-8">
            <div className="max-w-xl">
              <p className="text-xs font-medium text-[#C084FC] mb-2">05. Support</p>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#F3EEF9]">
                Contact &amp; Support
              </h2>
              <p className="mt-2 text-sm text-[#847798]">
                {siteData?.support?.note ||
                  'Support contact details are managed and updated by Alan inside Website Settings.'}
              </p>
            </div>
            {user?.isOwner && (
              <button
                type="button"
                onClick={() => navigate('owner')}
                className="text-xs font-medium text-[#F472B6] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                Edit support details in Owner Panel
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 pt-6 border-t border-[#261e34]">
            <div>
              <p className="text-xs text-[#847798]">Support Email</p>
              {siteData?.support?.email ? (
                <a
                  href={`mailto:${siteData.support.email}`}
                  className="mt-1 inline-block text-sm font-medium text-[#F3EEF9] hover:text-[#F472B6] transition-colors"
                >
                  {siteData.support.email}
                </a>
              ) : (
                <p className="mt-1 text-sm text-[#847798]">Added by Alan</p>
              )}
            </div>
            <div>
              <p className="text-xs text-[#847798]">Support Discord</p>
              <p className="mt-1 text-sm font-medium font-mono-tabular text-[#F3EEF9]">
                {siteData?.support?.discord || 'Added by Alan'}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#847798]">Response Hours</p>
              <p className="mt-1 text-sm font-medium text-[#F3EEF9]">
                {siteData?.support?.hours || 'Added by Alan'}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Bottom CTA Banner */}
      <section className="border-t border-[#261e34] bg-[#110d18]">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 py-16 flex flex-col md:flex-row md:items-center justify-between gap-8">
          <div className="max-w-xl">
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#F3EEF9] text-balance">
              Ready to join Malt&apos;s Army?
            </h2>
            <p className="mt-2.5 text-sm text-[#b9adc9]">
              Create your account directly to get the Member role immediately, verify to unlock live chats &amp; voice rooms, and request your Mod roles for Malt &amp; Alan to approve.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {!user ? (
              <>
                <button
                  type="button"
                  onClick={() => openAuthModal('login')}
                  className="px-6 py-3 rounded-lg bg-[#A855F7] hover:bg-[#9333EA] text-white font-semibold text-sm transition-colors cursor-pointer whitespace-nowrap"
                >
                  Member Sign In
                </button>
                <button
                  type="button"
                  onClick={() => openAuthModal('register')}
                  className="px-5 py-3 rounded-lg bg-transparent border border-[#392c4e] hover:border-[#A855F7] text-[#F3EEF9] font-medium text-sm transition-colors cursor-pointer whitespace-nowrap"
                >
                  Create Account
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => navigate('members')}
                className="px-6 py-3 rounded-lg bg-[#A855F7] hover:bg-[#9333EA] text-white font-semibold text-sm transition-colors cursor-pointer whitespace-nowrap"
              >
                Enter Member Area
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Quiet Footer */}
      <footer className="border-t border-[#261e34] bg-[#09070D]">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 py-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6 text-xs text-[#847798]">
          <div className="flex items-center gap-3">
            <img
              src="/src/assets/images/malts_army_logo_1798807343231.jpg"
              alt="Malt's Army logo"
              referrerPolicy="no-referrer"
              className="h-9 w-auto rounded-md border border-[#A855F7]/40 object-cover"
            />
            <div>
              <p className="font-display font-semibold text-sm text-[#F3EEF9]">
                {site?.name || "Malt's Army"}
              </p>
              <p className="mt-0.5">
                Community platform led by Alan &amp; Malt ·{' '}
                {isUrlAddress ? (
                  <a
                    href={serverAddress}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hover:text-[#F472B6] transition-colors"
                  >
                    {displayServerAddress}
                  </a>
                ) : (
                  <span>{displayServerAddress}</span>
                )}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <PWAInstallButton variant="subtle" />
            <button
              type="button"
              onClick={() => openAuthModal('register')}
              className="inline-flex items-center gap-1.5 hover:text-[#F3EEF9] transition-colors cursor-pointer"
            >
              <Users className="w-3.5 h-3.5" />
              <span>Join</span>
            </button>
            <button
              type="button"
              onClick={() => (user ? navigate('members') : openAuthModal('login'))}
              className="inline-flex items-center gap-1.5 hover:text-[#F3EEF9] transition-colors cursor-pointer"
            >
              <Shield className="w-3.5 h-3.5" />
              <span>{user ? 'Member Area' : 'Sign In'}</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('owner')}
              className="inline-flex items-center gap-1.5 hover:text-[#F472B6] transition-colors cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Owner Panel</span>
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
