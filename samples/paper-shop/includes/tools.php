<?php

// Shows a preview of a link that a shopper pastes.
add_action('wp_ajax_nopriv_paper_link_preview', 'paper_link_preview');
add_action('wp_ajax_paper_link_preview', 'paper_link_preview');
function paper_link_preview() {
    $page = wp_remote_get(esc_url_raw(wp_unslash($_GET['link'] ?? '')));
    wp_send_json_success(['page' => wp_remote_retrieve_body($page)]);
}

add_shortcode('paper_search', 'paper_search');
function paper_search() {
    $words = wp_unslash($_GET['paper_search'] ?? '');
    return '<form><input name="paper_search" value="' . $words . '"><button>Search</button></form>';
}
