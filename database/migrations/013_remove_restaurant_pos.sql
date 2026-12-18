-- Remove the unused Restaurant POS module from the ERP test and future schemas.
-- Core ERP billing, sales, inventory, customers, staff and audit tables are not touched.
DROP TABLE IF EXISTS
  public.restaurant_waiter_calls,
  public.restaurant_payments,
  public.restaurant_kitchen_ticket_items,
  public.restaurant_kitchen_tickets,
  public.restaurant_order_items,
  public.restaurant_orders,
  public.restaurant_table_sessions,
  public.restaurant_reservations,
  public.restaurant_menu_items,
  public.restaurant_menu_categories,
  public.restaurant_tables,
  public.restaurant_settings
CASCADE;

-- Remove the optional Restaurant POS feature toggle and its change-history rows.
DELETE FROM public.tenant_feature_audit WHERE feature_key = 'restaurant';
DELETE FROM public.tenant_feature_flags WHERE feature_key = 'restaurant';
