/** Only visible artwork and one nearby row become GPU entities. */
export class LibraryVisibleItems {
    constructor(root, invalidate) {
        this.visible = new Set(); this.nodes = new Set();
        this.observer = new IntersectionObserver(entries => {
            if (this.suspended) return;
            for (const entry of entries) {
                if (entry.isIntersecting) this.visible.add(entry.target);
                else this.visible.delete(entry.target);
            }
            invalidate();
        }, { root, rootMargin: '220px 0px', threshold: 0 });
    }

    suspend() { this.suspended = true; this.observer.disconnect(); }
    resume() {
        if (!this.suspended) return;
        this.suspended = false;
        for (const node of this.nodes) this.observer.observe(node);
    }

    sync(nodes) {
        const root = this.observer.root?.getBoundingClientRect?.();
        for (const node of this.nodes) if (!nodes.has(node)) { this.observer.unobserve(node); this.nodes.delete(node); this.visible.delete(node); }
        for (const node of nodes) if (!this.nodes.has(node)) {
            this.nodes.add(node);
            if (this.#isInViewport(node, root)) this.visible.add(node);
            this.observer.observe(node);
        }
    }

    /** Re-evaluate card visibility immediately after grid column or layout resizes. */
    refreshViewport() {
        const root = this.observer.root?.getBoundingClientRect?.();
        for (const node of this.nodes) {
            if (this.#isInViewport(node, root)) this.visible.add(node);
            else this.visible.delete(node);
        }
    }

    #isInViewport(node, root) {
        const rect = node.getBoundingClientRect?.();
        if (!rect || !rect.width) return false;
        const minTop = Math.max(0, root?.top || 0) - 220;
        const maxBottom = Math.min(globalThis.innerHeight, root?.bottom || globalThis.innerHeight) + 220;
        return rect.bottom > minTop && rect.top < maxBottom && rect.right > 0 && rect.left < globalThis.innerWidth;
    }

    dispose() { this.observer.disconnect(); this.nodes.clear(); this.visible.clear(); }
}
