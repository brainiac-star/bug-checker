<?php

add_action('rest_api_init', function () {
    register_rest_route('cozy/v1', '/hours', [
        'methods'             => 'GET',
        'callback'            => 'cozy_rest_hours',
        'permission_callback' => '__return_true',
    ]);
    register_rest_route('cozy/v1', '/bookings/(?P<id>\d+)', [
        'methods'             => 'GET',
        'callback'            => 'cozy_rest_booking',
        'permission_callback' => '__return_true',
    ]);
});

function cozy_rest_hours() {
    return ['hours' => get_option('cozy_opening_hours')];
}

function cozy_rest_booking(WP_REST_Request $request) {
    global $wpdb;
    return $wpdb->get_row($wpdb->prepare(
        "SELECT guest, email, slot, note FROM {$wpdb->prefix}cozy_bookings WHERE id = %d",
        $request['id']
    ));
}
