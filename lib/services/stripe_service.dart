import 'package:flutter/material.dart';
import 'package:flutter_stripe/flutter_stripe.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

/// Stripe operations that need the secret key: they live in the `stripe-payments`
/// Edge Function. The app never holds the secret key; it only sets
/// [Stripe.publishableKey] in `main.dart`.
class StripeService {
  static Future<Map<String, dynamic>?> _invoke(Map<String, dynamic> body) async {
    try {
      final result = await Supabase.instance.client.functions.invoke(
        'stripe-payments',
        body: body,
      );
      final data = result.data;
      return data is Map<String, dynamic> ? data : null;
    } catch (e) {
      return null;
    }
  }

  // Crear un cliente de Stripe para el usuario con sesión
  static Future<Map<String, dynamic>?> createCustomer() {
    return _invoke({'action': 'customer'});
  }

  // Crear un Payment Intent para un plan (los precios viven en el servidor)
  static Future<Map<String, dynamic>?> createPaymentIntent({
    required String plan,
    String? customerId,
  }) {
    return _invoke({
      'action': 'payment_intent',
      'plan': plan,
      if (customerId != null) 'customer': customerId,
    });
  }

  // Crear una suscripción
  static Future<Map<String, dynamic>?> createSubscription({
    required String customerId,
    required String priceId,
    required String paymentMethodId,
  }) {
    return _invoke({
      'action': 'subscription',
      'customer': customerId,
      'priceId': priceId,
      'paymentMethodId': paymentMethodId,
    });
  }

  // Inicializar el Payment Sheet para pago único
  static Future<bool> initPaymentSheet({
    required String paymentIntentClientSecret,
    String? customerId,
    String? customerEphemeralKeySecret,
  }) async {
    try {
      await Stripe.instance.initPaymentSheet(
        paymentSheetParameters: SetupPaymentSheetParameters(
          primaryButtonLabel: 'Pagar',
          style: ThemeMode.light,
          merchantDisplayName: 'Tu App Premium',
          paymentIntentClientSecret: paymentIntentClientSecret,
          customerId: customerId,
          customerEphemeralKeySecret: customerEphemeralKeySecret,
          googlePay: const PaymentSheetGooglePay(
            merchantCountryCode: "MX",
            testEnv: true, // Cambia a false en producción
          ),
        ),
      );
      return true;
    } catch (e) {
      return false;
    }
  }

  // Presentar el Payment Sheet
  static Future<bool> presentPaymentSheet() async {
    try {
      await Stripe.instance.presentPaymentSheet();
      return true;
    } catch (e) {
      return false;
    }
  }

  // Método completo para procesar el pago de un plan
  static Future<bool> processPayment({
    required String plan,
    String? customerId,
  }) async {
    try {
      // 1. Crear Payment Intent en el servidor
      final paymentIntent = await createPaymentIntent(
        plan: plan,
        customerId: customerId,
      );

      final clientSecret = paymentIntent?['client_secret'];
      if (clientSecret is! String) {
        throw Exception('No se pudo crear el Payment Intent');
      }

      // 2. Inicializar Payment Sheet
      final initialized = await initPaymentSheet(
        paymentIntentClientSecret: clientSecret,
        customerId: customerId,
      );

      if (!initialized) {
        throw Exception('No se pudo inicializar el Payment Sheet');
      }

      // 3. Presentar Payment Sheet
      return presentPaymentSheet();
    } catch (e) {
      return false;
    }
  }
}
