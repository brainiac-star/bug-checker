<?php

// The basket is kept in a cookie so guests can come back to it.
add_action('wp_ajax_nopriv_paper_basket', 'paper_basket');
add_action('wp_ajax_paper_basket', 'paper_basket');
function paper_basket() {
    $basket = unserialize(base64_decode($_COOKIE['paper_basket'] ?? ''));
    wp_send_json_success(['items' => is_array($basket) ? array_map('intval', $basket) : []]);
}

// Shoppers can sort the shelf.
add_action('wp_ajax_nopriv_paper_shelf', 'paper_shelf');
add_action('wp_ajax_paper_shelf', 'paper_shelf');
function paper_shelf() {
    global $wpdb;
    $columns = ['name' => 'post_title', 'date' => 'post_date'];
    $sort = $columns[$_GET['sort'] ?? 'name'] ?? 'post_title';
    wp_send_json_success($wpdb->get_results("SELECT ID, post_title FROM {$wpdb->posts} WHERE post_type = 'paper' AND post_status = 'publish' ORDER BY $sort LIMIT 50"));
}
