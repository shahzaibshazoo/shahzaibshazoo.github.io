// Feature-detect native Popover API before loading polyfill
if (!Object.hasOwn(HTMLElement.prototype, "popover")) {
  import("https://unpkg.com/@oddbird/popover-polyfill@latest/dist/popover.min.js").catch(() => {});
}

// Responsive navbar: inline when every link fits, native popover when narrow
const header = document.querySelector(".site-header");
const headerInner = document.querySelector(".header-inner");
const navMenu = document.getElementById("site-menu");

if (header && headerInner && navMenu) {
  let lastHeaderWidth = 0;

  const syncNavLayout = (force = false) => {
    const currentWidth = header.clientWidth;
    const isCurrentlyWide = header.classList.contains("is-wide");

    if (!force && !isCurrentlyWide && currentWidth <= lastHeaderWidth) {
      return;
    }
    lastHeaderWidth = currentWidth;

    const wasOpen = !isCurrentlyWide && navMenu.matches(":popover-open");

    header.classList.add("is-measuring");
    header.classList.add("is-wide");
    navMenu.removeAttribute("popover");

    const fitsInline = headerInner.scrollWidth <= headerInner.clientWidth;

    if (!fitsInline) {
      header.classList.remove("is-wide");
      navMenu.setAttribute("popover", "auto");
      if (wasOpen && typeof navMenu.showPopover === "function") {
        try {
          navMenu.showPopover();
        } catch {
          // Ignore if top-layer state changed during resize
        }
      }
    }

    requestAnimationFrame(() => {
      header.classList.remove("is-measuring");
    });
  };

  const ro = new ResizeObserver(() => syncNavLayout(false));
  ro.observe(header);
  ro.observe(navMenu);

  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => syncNavLayout(true));
  }
  syncNavLayout(true);

  // Close mobile popover when a section link is activated
  navMenu.addEventListener("click", (event) => {
    const link = event.target.closest("a[href^='#']");
    if (link && navMenu.hasAttribute("popover") && typeof navMenu.hidePopover === "function") {
      try {
        navMenu.hidePopover();
      } catch {
        // Already closed
      }
    }
  });
}

// Publication category filter with accessible pressed states and live count
const filterButtons = Array.from(document.querySelectorAll(".filter-btn"));
const pubRows = Array.from(document.querySelectorAll(".pub-row"));
const pubStatus = document.getElementById("pub-status");

if (filterButtons.length > 0 && pubRows.length > 0) {
  const applyFilter = (category) => {
    let visibleCount = 0;

    for (const row of pubRows) {
      const show = category === "all" || row.dataset.category === category;
      row.hidden = !show;
      if (show) visibleCount += 1;
    }

    for (const btn of filterButtons) {
      btn.setAttribute("aria-pressed", String(btn.dataset.filter === category));
    }

    if (pubStatus) {
      pubStatus.textContent = `Showing ${visibleCount} of ${pubRows.length} papers`;
    }
  };

  for (const btn of filterButtons) {
    btn.addEventListener("click", () => {
      applyFilter(btn.dataset.filter || "all");
    });
  }
}

// Highlight active section in navigation using IntersectionObserver
const navLinks = Array.from(document.querySelectorAll("#site-menu a[href^='#']"));
const sections = navLinks
  .map((link) => document.querySelector(link.getAttribute("href")))
  .filter(Boolean);

if (sections.length > 0 && "IntersectionObserver" in window) {
  const setCurrentSection = (id) => {
    for (const link of navLinks) {
      if (link.getAttribute("href") === `#${id}`) {
        link.setAttribute("aria-current", "location");
      } else {
        link.removeAttribute("aria-current");
      }
    }
  };

  const observer = new IntersectionObserver(
    (entries) => {
      const visible = entries
        .filter((e) => e.isIntersecting)
        .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
      if (visible.length > 0) {
        setCurrentSection(visible[0].target.id);
      }
    },
    { rootMargin: "-18% 0px -65% 0px", threshold: 0 }
  );

  for (const section of sections) {
    observer.observe(section);
  }
}

// Keep footer copyright year current
const yearNode = document.getElementById("year");
if (yearNode) {
  yearNode.textContent = String(new Date().getFullYear());
}
