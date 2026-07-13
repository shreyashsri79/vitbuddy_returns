import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/auth/session_provider.dart';
import '../../core/config/app_config.dart';
import '../../core/widgets/common.dart';
import '../../data/api/providers.dart';
import '../../data/models/user.dart';

class LoginScreen extends ConsumerStatefulWidget {
  const LoginScreen({super.key});

  @override
  ConsumerState<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends ConsumerState<LoginScreen> {
  final _email = TextEditingController(text: AppConfig.useFakeApi ? 'demo.user2022@vitstudent.ac.in' : '');
  final _password = TextEditingController(text: AppConfig.useFakeApi ? 'password' : '');
  bool _busy = false;

  Future<void> _login() async {
    setState(() => _busy = true);
    try {
      await ref.read(sessionProvider.notifier).login(_email.text.trim(), _password.text);
    } catch (e) {
      if (mounted) showSnack(context, e.toString());
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 420),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text('VITBuddy', textAlign: TextAlign.center, style: Theme.of(context).textTheme.displaySmall?.copyWith(fontWeight: FontWeight.bold)),
                  Text('Your campus, one app', textAlign: TextAlign.center, style: Theme.of(context).textTheme.bodyMedium),
                  const SizedBox(height: 32),
                  if (AppConfig.useFakeApi)
                    Card(
                      child: Padding(
                        padding: const EdgeInsets.all(12),
                        child: Text('🧪 Offline demo mode — any credentials work, OTP is ${AppConfig.fakeOtp}',
                            style: Theme.of(context).textTheme.bodySmall),
                      ),
                    ),
                  const SizedBox(height: 16),
                  TextField(controller: _email, decoration: const InputDecoration(labelText: 'University email'), keyboardType: TextInputType.emailAddress),
                  const SizedBox(height: 12),
                  TextField(controller: _password, decoration: const InputDecoration(labelText: 'Password'), obscureText: true),
                  const SizedBox(height: 20),
                  FilledButton(
                    onPressed: _busy ? null : _login,
                    child: _busy ? const SizedBox.square(dimension: 20, child: CircularProgressIndicator(strokeWidth: 2)) : const Text('Sign in'),
                  ),
                  TextButton(onPressed: () => context.push('/register'), child: const Text('New here? Create account')),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class RegisterScreen extends ConsumerStatefulWidget {
  const RegisterScreen({super.key});

  @override
  ConsumerState<RegisterScreen> createState() => _RegisterScreenState();
}

class _RegisterScreenState extends ConsumerState<RegisterScreen> {
  final _form = GlobalKey<FormState>();
  final _name = TextEditingController();
  final _regNo = TextEditingController();
  final _email = TextEditingController();
  final _password = TextEditingController();
  bool _busy = false;

  Future<void> _register() async {
    if (!_form.currentState!.validate()) return;
    setState(() => _busy = true);
    try {
      await ref.read(authApiProvider).register(
            email: _email.text.trim(),
            password: _password.text,
            fullName: _name.text.trim(),
            regNo: _regNo.text.trim().toUpperCase(),
          );
      if (mounted) context.push('/otp', extra: _email.text.trim());
    } catch (e) {
      if (mounted) showSnack(context, e.toString());
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Create account')),
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(24),
          child: Form(
            key: _form,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                TextFormField(
                  controller: _name,
                  decoration: const InputDecoration(labelText: 'Full name'),
                  validator: (v) => (v == null || v.trim().length < 3) ? 'Enter your full name' : null,
                ),
                const SizedBox(height: 12),
                TextFormField(
                  controller: _regNo,
                  decoration: const InputDecoration(labelText: 'Registration number', hintText: '22BCE1234'),
                  textCapitalization: TextCapitalization.characters,
                  validator: (v) => RegExp(r'^[0-9]{2}[A-Za-z]{3}[0-9]{4}$').hasMatch(v?.trim() ?? '')
                      ? null
                      : 'Format: 22BCE1234',
                ),
                const SizedBox(height: 12),
                TextFormField(
                  controller: _email,
                  decoration: const InputDecoration(labelText: 'University email', hintText: 'name.year@vitstudent.ac.in'),
                  keyboardType: TextInputType.emailAddress,
                  validator: (v) => (v != null && v.contains('@')) ? null : 'Enter your university email',
                ),
                const SizedBox(height: 12),
                TextFormField(
                  controller: _password,
                  decoration: const InputDecoration(labelText: 'Password (min 8 chars)'),
                  obscureText: true,
                  validator: (v) => (v != null && v.length >= 8) ? null : 'At least 8 characters',
                ),
                const SizedBox(height: 24),
                FilledButton(
                  onPressed: _busy ? null : _register,
                  child: _busy ? const SizedBox.square(dimension: 20, child: CircularProgressIndicator(strokeWidth: 2)) : const Text('Send OTP'),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class OtpScreen extends ConsumerStatefulWidget {
  const OtpScreen({super.key, required this.email});

  final String email;

  @override
  ConsumerState<OtpScreen> createState() => _OtpScreenState();
}

class _OtpScreenState extends ConsumerState<OtpScreen> {
  final _code = TextEditingController();
  bool _busy = false;

  Future<void> _verify() async {
    setState(() => _busy = true);
    try {
      await ref.read(sessionProvider.notifier).verifyOtp(widget.email, _code.text.trim());
      // Router redirect takes over: session exists, profile null → profile setup.
    } catch (e) {
      if (mounted) showSnack(context, e.toString());
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Verify email')),
      body: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text('Enter the 6-digit code sent to\n${widget.email}', textAlign: TextAlign.center),
            const SizedBox(height: 24),
            TextField(
              controller: _code,
              decoration: const InputDecoration(labelText: 'OTP'),
              keyboardType: TextInputType.number,
              maxLength: 6,
              textAlign: TextAlign.center,
              style: const TextStyle(fontSize: 24, letterSpacing: 12),
            ),
            const SizedBox(height: 12),
            FilledButton(
              onPressed: _busy ? null : _verify,
              child: _busy ? const SizedBox.square(dimension: 20, child: CircularProgressIndicator(strokeWidth: 2)) : const Text('Verify'),
            ),
          ],
        ),
      ),
    );
  }
}

class ProfileSetupScreen extends ConsumerStatefulWidget {
  const ProfileSetupScreen({super.key});

  @override
  ConsumerState<ProfileSetupScreen> createState() => _ProfileSetupScreenState();
}

class _ProfileSetupScreenState extends ConsumerState<ProfileSetupScreen> {
  final _form = GlobalKey<FormState>();
  final _block = TextEditingController();
  final _room = TextEditingController();
  final _branch = TextEditingController();
  final _school = TextEditingController();
  String _messType = 'veg';
  int _semester = 5;
  bool _busy = false;

  Future<void> _save() async {
    if (!_form.currentState!.validate()) return;
    setState(() => _busy = true);
    try {
      await ref.read(sessionProvider.notifier).saveProfile(StudentProfile(
            hostelBlock: _block.text.trim(),
            roomNo: _room.text.trim(),
            branch: _branch.text.trim(),
            school: _school.text.trim(),
            messType: _messType,
            semesterIndex: _semester,
          ));
    } catch (e) {
      if (mounted) showSnack(context, e.toString());
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    String? req(String? v) => (v == null || v.trim().isEmpty) ? 'Required' : null;
    return Scaffold(
      appBar: AppBar(title: const Text('Set up your profile'), automaticallyImplyLeading: false),
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(24),
          child: Form(
            key: _form,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(children: [
                  Expanded(child: TextFormField(controller: _block, decoration: const InputDecoration(labelText: 'Hostel block', hintText: 'A Block'), validator: req)),
                  const SizedBox(width: 12),
                  Expanded(child: TextFormField(controller: _room, decoration: const InputDecoration(labelText: 'Room no.', hintText: '512'), validator: req)),
                ]),
                const SizedBox(height: 12),
                TextFormField(controller: _branch, decoration: const InputDecoration(labelText: 'Branch', hintText: 'CSE Core'), validator: req),
                const SizedBox(height: 12),
                TextFormField(controller: _school, decoration: const InputDecoration(labelText: 'School', hintText: 'SCOPE'), validator: req),
                const SizedBox(height: 16),
                DropdownButtonFormField<String>(
                  initialValue: _messType,
                  decoration: const InputDecoration(labelText: 'Mess type'),
                  items: const [
                    DropdownMenuItem(value: 'veg', child: Text('Veg')),
                    DropdownMenuItem(value: 'non_veg', child: Text('Non-Veg')),
                    DropdownMenuItem(value: 'special', child: Text('Special')),
                  ],
                  onChanged: (v) => setState(() => _messType = v!),
                ),
                const SizedBox(height: 16),
                DropdownButtonFormField<int>(
                  initialValue: _semester,
                  decoration: const InputDecoration(labelText: 'Current semester'),
                  items: [for (var i = 1; i <= 10; i++) DropdownMenuItem(value: i, child: Text('Semester $i'))],
                  onChanged: (v) => setState(() => _semester = v!),
                ),
                const SizedBox(height: 24),
                FilledButton(
                  onPressed: _busy ? null : _save,
                  child: _busy ? const SizedBox.square(dimension: 20, child: CircularProgressIndicator(strokeWidth: 2)) : const Text('Finish'),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
