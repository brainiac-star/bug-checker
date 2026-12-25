<?php

// Customers can cancel an order.
add_action('wp_ajax_paper_cancel_order', 'paper_cancel_order');
function paper_cancel_order() {
    check_ajax_referer('paper');
    wp_delete_post((int) ($_POST['order'] ?? 0), true);
    wp_send_json_success();
}

// Customers can add a note to their own order.
add_action('wp_ajax_paper_order_note', 'paper_order_note');
function paper_order_note() {
    check_ajax_referer('paper');
    $order = get_post((int) ($_POST['order'] ?? 0));
    if (!$order || $order->post_type !== 'paper_order' || (int) $order->post_author !== get_current_user_id()) {
        wp_send_json_error('Not your order', 403);
    }
    update_post_meta($order->ID, 'paper_note', sanitize_textarea_field(wp_unslash($_POST['note'] ?? '')));
    wp_send_json_success();
}

add_action('rest_api_init', function () {
    register_rest_route('paper/v1', '/orders', [
        'methods'             => 'GET',
        'callback'            => 'paper_rest_orders',
        'permission_callback' => 'paper_is_shopkeeper',
    ]);
});

function paper_is_shopkeeper() {
    return current_user_can('edit_others_posts');
}

function paper_rest_orders() {
    return get_posts(['post_type' => 'paper_order', 'numberposts' => 100, 'post_status' => 'any']);
}
