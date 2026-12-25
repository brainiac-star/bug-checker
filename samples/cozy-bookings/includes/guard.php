<?php

/** Stops the request unless it comes from an administrator's own page. */
function cozy_require_admin() {
    check_ajax_referer('cozy_admin', 'nonce');
    if (!current_user_can('manage_options')) {
        wp_send_json_error('Not allowed', 403);
    }
}

/** Safe text for showing on a page. */
function cozy_text($value) {
    return esc_html(wp_strip_all_tags((string) $value));
}
