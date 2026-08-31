def test_auth_module_imports():
    import lib.auth

    assert lib.auth.COOKIE_NAME == "sid"
    assert hasattr(lib.auth, "hash_password")
    assert hasattr(lib.auth, "verify_password")


def test_verify_legacy_seed_hash():
    import lib.auth

    legacy_hash = "a1432aaeb8dc5fed$e732db84e3fcf54b3c9bb9336f85d7d6f60b68edb224cc62e6b2eaf8ae66c5e2"
    assert lib.auth.verify_password("Staff123!", legacy_hash) is True
